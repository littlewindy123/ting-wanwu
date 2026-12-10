importScripts('queue.js', 'douyin.js');
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });

// Keep commands alive when Edge dismisses the popup, and serialize both views per window.
const pending = new Map();
// The playback queue is per window, but two windows can edit the same search history.
let historyWrite = Promise.resolve();
function editHistory(key, edit) {
  const task = historyWrite.then(async () => {
    const previous = (await chrome.storage.local.get(key))[key] || [];
    const entries = edit(previous);
    await chrome.storage.local.set({ [key]: entries });
    return entries;
  });
  historyWrite = task.catch(() => {});
  return task;
}
async function syncPlayback(session, windowId) {
  const tabs = await chrome.tabs.query({ windowId, url: playerSites });
  const rank = t => Number(t.audible) * 4 + Number(t.active) * 2 + Number(t.id === session.playerTab);
  let fallback;
  for (const tab of tabs.sort((a, b) => rank(b) - rank(a))) {
    if (tab.discarded || (tab.id === session.searchTab && !tab.audible)) continue;
    try {
      const managed = tab.id === session.playerTab && session.items[session.index]?.url === videoAddress(tab.url);
      const monitor = tab.id === session.playerTab ? {
        auto: !!session.auto && (managed || (!!session.external && session.items.length > 0)), stopKey: session.stopKey
      } : null;
      const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: controlVideo, args: ['state', null, null, monitor] });
      const state = frame?.result;
      if (!state) continue;
      if (state.playing) { fallback = { tab, state }; break; }
      if (tab.id === session.playerTab && (session.external || managed)) fallback = { tab, state };
    } catch { /* A candidate may navigate or close while being inspected. */ }
  }
  if (!fallback) {
    delete session.actualRate;
    session.stats = null;
    if (session.external) {
      delete session.external;
      delete session.level;
      session.message = '等待视频页开始播放。';
    }
    session.playing = false;
    return;
  }
  const { tab, state } = fallback;
  if (session.stopKey !== state.timeline?.key) delete session.stopKey;
  const managed = tab.id === session.playerTab && session.items[session.index]?.url === videoAddress(tab.url);
  session.playerTab = tab.id;
  if (!managed) {
    session.external = { title: state.title || '当前视频', url: tab.url, tag: siteName(tab.url) };
    session.index = -1;
  } else delete session.external;
  session.level = state.level;
  session.actualRate = state.rate;
  session.stats = state.stats;
  session.playing = state.playing;
  if (state.playing) session.recovery = false;
  if (!session.recovery) session.message = state.playing ? (state.muted ? '播放器已静音' : `已连接${siteName(tab.url)}播放器`) : '已暂停';
  return state.timeline;
}

async function command({ action, windowId, term, index, volume, featured, sort, seek, auto, event, tabId, resultUrl, stopKey, platform, rate, group, choice }) {
  const key = `window:${windowId}`;
  const session = (await chrome.storage.session.get(key))[key] || {
    items: [], index: -1, term: '', message: '选择平台，搜索想听的视频。'
  };
  const before = JSON.stringify(session);
  if (session.privateWindow === undefined) session.privateWindow = (await chrome.windows.get(windowId)).incognito;
  const historyKey = `searchHistory:${(action === 'platform' ? platform : session.platform) === 'bilibili' ? 'bilibili' : 'douyin'}`;
  const { bookmark, preferredVolume, preferredRate } = await chrome.storage.local.get(['bookmark','preferredVolume','preferredRate']);
  if (session.volume == null && Number.isInteger(preferredVolume)) session.volume = preferredVolume;
  let timeline;
  try {
    let afterVerification = false;
    const blocked = session.challenge;
    if (blocked && action === 'platform' && platform === 'douyin') {
      session.platform = 'douyin';
      session.searchTab = blocked.tabId;
      session.results = [];
      session.searchPage = null;
      throw new Error('请先在抖音搜索页完成安全验证。');
    }
    if (action === 'openChallenge' || action === 'checkChallenge') {
      if (!blocked) throw new Error('当前没有待处理的验证。');
      const tab = await chrome.tabs.get(blocked.tabId).catch(() => null);
      if (!tab || tab.windowId !== windowId || !tab.url?.startsWith('https://www.douyin.com/')) {
        delete session.challenge;
        throw new Error('原搜索页已关闭或离开抖音，请重新搜索。');
      }
      if (action === 'openChallenge') {
        await chrome.tabs.update(tab.id, { active: true });
      } else {
        const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: readResults });
        if (frame.result.verify) throw new Error('请先在抖音搜索页完成安全验证。');
        delete session.challenge;
        if (!session.searchPage) {
          action = 'search';
          term = blocked.term;
          sort = blocked.sort;
          afterVerification = true;
        } else session.message = '验证页已关闭，可以继续加载或筛选。';
      }
    } else if (blocked && ['search','filter','more','groupMore','inspectFilters','nativeFilter'].includes(action) && session.platform !== 'bilibili') {
      throw new Error('请先在抖音搜索页完成安全验证。');
    }
    let resumeTime;
    if (action === 'rate') {
      if (!playbackRates.includes(rate)) throw new Error('不支持这个播放速度。');
      const track = session.external || session.items[session.index];
      if (track && session.playerTab != null) {
        const tab = await chrome.tabs.get(session.playerTab);
        if (tab.windowId !== windowId || videoAddress(tab.url) !== videoAddress(track.url)) throw new Error('视频已切换，请重新选择倍速。');
        const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: controlVideo, args: ['rate', null, null, null, rate] });
        if (frame.result?.rate !== rate) throw new Error('播放器暂时无法切换倍速。');
        timeline = frame.result.timeline;
      }
      await chrome.storage.local.set({ preferredRate: rate });
      session.actualRate = rate;
      session.message = `播放速度已设为 ${rate}×`;
    }
    if (action === 'mediaEvent') {
      const managed = session.items[session.index]?.url === event.url;
      const external = session.external?.url === event.page;
      if (session.playerTab !== tabId || (!managed && !external)) return;
      if (!Number.isFinite(event.time) || !Number.isFinite(event.duration) || event.duration <= 0) return;
      if (!event.ended) {
        if (!/^https:\/\/(?:www\.douyin\.com\/video\/\d+|www\.bilibili\.com\/(?:video\/(?:BV[a-zA-Z0-9]+|av\d+)\/(?:\?p=\d+)?|bangumi\/play\/ep\d+))$/.test(event.url)) return;
        // A restored tab can autoplay from zero before the user chooses 接着听.
        if (session.offerResume && bookmark?.items[bookmark.index]?.url === event.url && event.time + 8 < bookmark.time) return;
        if (event.time >= 1 && event.time < event.duration - 0.5) {
          const items = managed ? session.items : [{ title: session.external.title, url: event.url }, ...session.items];
          await chrome.storage.local.set({ bookmark: { items, index: managed ? session.index : 0, time: event.time,
            auto: !!session.auto, platform: session.platform || 'douyin', sort: session.sort || '综合排序',
            term: managed ? session.term : '', featured: managed && !!session.featured } });
        }
        return;
      }
      if (bookmark?.items[bookmark.index]?.url === event.url) await chrome.storage.local.remove('bookmark');
      if (event.stopped || session.stopKey) {
        delete session.stopKey;
        session.playing = false;
        session.message = '本条已播完，已停止。';
        await chrome.storage.session.set({ [key]: session });
        return;
      }
      if (!session.auto || session.index + 1 >= session.items.length) return;
      const tab = await chrome.tabs.get(tabId);
      if (tab.url !== event.page || tab.windowId !== windowId) return;
      action = 'select';
      index = session.index + 1;
    }
    if (action === 'enqueue' || action === 'playResult') {
      const item = session.results?.find(r => r.url === resultUrl);
      if (!item) throw new Error('搜索结果已更新，请重新选择。');
      if (action === 'playResult' && !session.items.length) {
        session.items = durationResults(session.results, session.searchPage).slice();
        index = session.items.findIndex(r => r.url === resultUrl);
      } else if (action === 'playResult' && [session.items[session.index]?.url, session.items[session.index]?.sourceUrl].includes(resultUrl)) {
        index = session.index;
      } else {
        index = session.index + 1;
        const existing = session.items.findIndex((r, i) => i >= index && (r.url === resultUrl || r.sourceUrl === resultUrl));
        if (existing >= index) session.items.splice(existing, 1);
        session.items.splice(index, 0, item);
      }
      if (action === 'playResult') action = 'select';
      else {
        session.message = `已排到下一条 · 连续播放已${session.auto ? '开启' : '关闭'}`;
        if (bookmark && session.items[session.index]?.url === bookmark.items[bookmark.index]?.url) {
          await chrome.storage.local.set({ bookmark: { ...bookmark, items: session.items, index: session.index } });
        }
      }
    }
    if (action === 'resume') {
      if (!bookmark?.items[bookmark.index]) throw new Error('没有可恢复的播放记录。');
      const url = bookmark.items[bookmark.index].url;
      const tabs = await chrome.tabs.query({ windowId, url: playerSites });
      const tab = tabs.find(t => videoAddress(t.url) === url) || tabs.find(t => t.id === session.playerTab) ||
        await chrome.tabs.create({ windowId, url, active: false });
      Object.assign(session, { items: bookmark.items, auto: bookmark.auto, platform: bookmark.platform || 'douyin', featured: bookmark.featured, term: bookmark.term,
        sort: bookmark.sort, playerTab: tab.id, external: null });
      resumeTime = bookmark.time;
      index = bookmark.index;
      action = 'select';
    }
    if (['select', 'seek', 'play'].includes(action)) session.offerResume = false;
    if (action === 'state' && session.offerResume === undefined) session.offerResume = !!bookmark;
    if (action === 'clearHistory' || action === 'removeHistory') {
      if (!session.privateWindow) await editHistory(historyKey, entries => action === 'clearHistory' ? [] : entries.filter(entry => entry !== term));
    } else if (action === 'stopAfter') {
      session.stopKey = stopKey || null;
      timeline = await syncPlayback(session, windowId);
    } else if (action === 'auto') {
      session.auto = !!auto;
      timeline = await syncPlayback(session, windowId);
    } else if (action === 'state') {
      timeline = await syncPlayback(session, windowId);
    } else if (action === 'volume') {
      if (!Number.isInteger(volume) || volume < 0 || volume > 100) throw new Error('音量须在 0–100% 之间。');
      session.volume = volume;
      await chrome.storage.local.set({ preferredVolume: volume });
      const track = session.external || session.items[session.index];
      if (track && session.playerTab) {
        const tab = await chrome.tabs.get(session.playerTab);
        if (tab.windowId === windowId && (videoAddress(tab.url) === videoAddress(track.url) || (session.external && playerSites.some(site => tab.url?.startsWith(site.slice(0,-1)))))) {
          await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: controlVideo, args: ['volume', volume] });
          session.level = volume;
        }
      }
    } else if (['more','groupMore','inspectFilters','nativeFilter'].includes(action)) {
      await updateSearchResults(action, session, windowId, group, choice);
    } else if (action === 'durationFilter') {
      if (!session.searchPage || !Number.isInteger(choice) || !durationChoices[choice]) throw new Error('请重新搜索后选择时长。');
      session.searchPage.duration = choice;
      session.message = '已按时长筛选当前加载的视频。';
    } else if (action === 'search' || action === 'filter' || action === 'platform') {
      session.searchPage = null;
      if (action === 'platform') {
        Object.assign(session, { platform: platform === 'bilibili' ? platform : 'douyin', featured: false, results: [], sort: '综合排序', term });
      } else if (action === 'filter') {
        Object.assign(session, { featured: session.platform !== 'bilibili' && featured, results: [], term });
      }
      const requestedOrder = ['综合排序', '最新发布', session.platform === 'bilibili' ? '最多播放' : '最多点赞'].includes(sort) ? sort : '综合排序';
      if (session.featured || term) {
        session.results = await searchVideos(term, session, windowId, requestedOrder, afterVerification);
        session.sort = requestedOrder;
        session.term = term;
        if (term && !session.privateWindow) {
          await editHistory(historyKey, entries => [term, ...entries.filter(entry => entry !== term)].slice(0, 12));
        }
        session.message = session.results.length ? '选择立即播放，或排到下一条。' : '没有匹配的视频，试试其他关键词。';
      } else session.message = '输入关键词搜索视频。';
    } else if (['select','play','pause','open','seek'].includes(action) && (session.external || (session.items.length && (session.index >= 0 || action === 'select')))) {
      let tab = (await chrome.tabs.query({ windowId, url: playerSites })).find(t => t.id === session.playerTab);
      if (!tab && action === 'select' && session.items[index]) {
        tab = await chrome.tabs.create({ windowId, url: session.items[index].url, active: false });
        session.playerTab = tab.id;
      }
      if (!tab) throw new Error('播放标签页已关闭，请重新选择视频。');
      if (action === 'open') await chrome.tabs.update(tab.id, { active: true });
      if (action === 'select') {
        delete session.stopKey;
        session.stats = null;
        session.index = index;
        delete session.external;
      }
      const url = session.external ? tab.url : session.items[session.index].url;
      let state;
      if (action === 'seek') {
        if (tab.id !== seek?.tabId) throw new Error('播放页已切换，请重新调整进度。');
        const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: controlVideo, args: ['seek', null, seek] });
        state = frame.result;
        if (!state) throw new Error('未找到正在控制的视频。');
      } else if (action === 'select' || action === 'play' || action === 'pause') {
        const navigate = videoAddress(tab.pendingUrl || tab.url) !== videoAddress(url);
        if (navigate) await chrome.tabs.update(tab.id, { url });
        const args = [resumeTime != null ? 'resume' : action === 'pause' ? 'pause' : 'play',
          action === 'pause' ? null : session.volume ?? 10, resumeTime != null ? { time: resumeTime } : null,
          { auto: !!session.auto && (!session.external || session.items.length > 0), stopKey: session.stopKey },
          playbackRates.includes(preferredRate) ? preferredRate : null];
        if (session.external) {
          const [frame] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: controlVideo, args });
          state = frame.result;
        } else state = await waitForPage(tab.id, url, controlVideo, args, Boolean);
        if (!state) throw new Error('当前页面没有可控制的播放器。');
        if (!session.external && state.page && url.startsWith('https://www.bilibili.com/video/') &&
            videoAddress(state.page).startsWith('https://www.bilibili.com/bangumi/play/')) {
          session.items[session.index] = { ...session.items[session.index], url: videoAddress(state.page), sourceUrl: url };
        }
        session.recovery = !!state.error;
      }
      if (state) {
        session.actualRate = state.rate;
        timeline = state.timeline;
        session.stats = state.stats || null;
        session.playing = !!state.playing;
        if (state.playing) session.recovery = false;
        if (state.error) session.message = state.error;
        else if (!session.recovery) {
          session.message = !state.playing ? '已暂停' : state.muted ? '播放器已静音' :
            tab.audible && !tab.active ? '后台播放中 · 已检测到音频' : '正在播放';
        }
      }
    }
  } catch (error) {
    if (error.message === '请先在抖音搜索页完成安全验证。' && !session.challenge) {
      session.challenge = { tabId: session.searchTab, term: term ?? session.term, sort: sort || session.sort || '综合排序' };
    }
    session.message = error.message;
    if (action === 'select' || action === 'play') session.recovery = true;
    if (['select','play','pause','resume'].includes(action)) session.playing = false;
  }
  if (before !== JSON.stringify(session)) await chrome.storage.session.set({ [key]: session });
  const history = session.privateWindow ? [] : (await chrome.storage.local.get(historyKey))[historyKey] || [];
  return { ...session, history, rate: session.actualRate ?? preferredRate ?? 1, timeline, resume: bookmark ? { title: bookmark.items[bookmark.index].title, time: bookmark.time,
    url: bookmark.items[bookmark.index].url } : null };
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message.action === 'mediaEvent') {
    if (!sender.tab || sender.frameId !== 0 || !playerSites.some(site => sender.url?.startsWith(site.slice(0,-1)))) return;
    message = { action: 'mediaEvent', windowId: sender.tab.windowId, tabId: sender.tab.id, event: message };
  } else if (sender.url?.split('?')[0] !== chrome.runtime.getURL('panel.html') || !Number.isInteger(message.windowId)) return;
  const previous = pending.get(message.windowId) || Promise.resolve();
  const task = previous.catch(() => {}).then(() => command(message));
  pending.set(message.windowId, task);
  task.then(reply, error => reply({ error: error.message })).finally(() => {
    if (pending.get(message.windowId) === task) pending.delete(message.windowId);
  });
  return true;
});
chrome.windows.onRemoved.addListener(id => chrome.storage.session.remove(`window:${id}`));
