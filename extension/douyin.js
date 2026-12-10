// These functions run inside the selected Douyin page via chrome.scripting.
function readResults() {
  const videos = new Map();
  for (const link of document.querySelectorAll('[data-aweme-id], [href*="/video/"], [href*="modal_id="]')) {
    const url = new URL(link.getAttribute('href') || location.href, location.href);
    const id = link.dataset.awemeId || url.pathname.match(/^\/video\/(\d+)/)?.[1] || url.searchParams.get('modal_id');
    if (url.origin !== location.origin || !id || !/^\d+$/.test(id)) continue;
    const title = link.innerText.trim() || link.getAttribute('aria-label') || link.querySelector('img')?.alt;
    if (title && !videos.has(id)) videos.set(id, { title, url: `${location.origin}/video/${id}` });
    if (videos.size >= 30) break;
  }
  return { items: [...videos.values()], login: document.body.innerText.includes('登录后即可搜索'), verify: document.title.includes('验证码') };
}

function readFeatured() {
  const cards = document.querySelectorAll('.discover-video-card-item[data-aweme-id]');
  const items = new Map();
  for (const card of cards) {
    const id = card.dataset.awemeId;
    const title = card.innerText.trim() || card.querySelector('img[alt]')?.alt.trim();
    if (/^\d+$/.test(id) && title) items.set(id, { title, url: `${location.origin}/video/${id}`, tag: '抖音精选' });
  }
  return { items: [...items.values()], verify: document.title.includes('验证码') };
}

function readBilibiliResults() {
  const items = new Map();
  for (const link of document.querySelectorAll('a[href*="/video/"]')) {
    const url = new URL(link.href);
    const match = url.pathname.match(/^\/video\/(BV[a-zA-Z0-9]+|av\d+)\/?$/);
    if (!match || url.hostname !== 'www.bilibili.com' || items.has(match[1])) continue;
    const card = link.closest('.bili-video-card, .video-item, .video-list-item') || link;
    const heading = card.querySelector('h3, .title');
    const title = heading?.getAttribute('title') || heading?.textContent.trim() || link.title || link.textContent.trim();
    if (!title) continue;
    items.set(match[1], { title, url: `https://www.bilibili.com/video/${match[1]}/`, tag: 'B站',
      lengthLabel: card.querySelector('.bili-video-card__stats__duration')?.textContent.trim() });
    if (items.size === 30) break;
  }
  const text = document.body.innerText;
  return { items: [...items.values()], empty: /没有找到|未找到相关|暂无搜索结果/.test(text), verify: /安全验证|访问异常/.test(document.title) };
}

async function applySearchOrder(label) {
  const sortOptions = () => [...document.querySelectorAll('[data-index1="0"][data-index2]')];
  const filter = [...document.querySelectorAll('span')].find(el => el.textContent.trim() === '筛选');
  if (!filter) return { error: '当前搜索页没有提供排序筛选。' };
  filter.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  const delay = () => new Promise(resolve => setTimeout(resolve, 150));
  const deadline = Date.now() + 10000;
  while (!sortOptions().length && Date.now() < deadline) await delay();
  const options = sortOptions();
  const option = options.find(el => el.textContent.trim() === label);
  if (!option) return { error: `抖音当前未提供「${label}」。` };
  const selected = el => el.getAttribute('aria-selected') === 'true' || [...el.classList].some(name =>
    options.every(other => other === el || !other.classList.contains(name)));
  if (selected(option)) return { applied: true };

  const selector = '[data-aweme-id], [href*="/video/"], [href*="modal_id="]';
  const cards = () => [...document.querySelectorAll(selector)];
  const ids = nodes => nodes.map(n => n.dataset.awemeId || n.getAttribute('href')).join('|');
  const before = cards();
  const original = ids(before);
  option.click();
  while (Date.now() < deadline) {
    await delay();
    const after = cards();
    if (after.length && (ids(after) !== original || before.some(n => !n.isConnected))) return { applied: true };
  }
  return { error: '未能确认抖音已更新排序结果，请再试一次。' };
}

async function controlVideo(action, volume = null, seek = null, monitor = null, rate = null) {
  const videos = [...document.querySelectorAll('video, audio')];
  const running = videos.filter(v => !v.paused && !v.ended);
  const video = running.find(v => !v.muted && v.volume > 0) || running[0]
    || videos.find(v => v.currentTime > 0 && v.getBoundingClientRect().height > 0)
    || videos.find(v => v.getBoundingClientRect().height > 0);
  if (!video) return null;
  if (rate !== null && ['rate', 'play', 'resume'].includes(action)) {
    video.preservesPitch = true;
    video.defaultPlaybackRate = rate;
    video.playbackRate = rate;
  }
  const bili = location.hostname === 'www.bilibili.com';
  const card = video.closest('[data-e2e="feed-active-video"], [data-aweme-id], [data-e2e="feed-video"]');
  const mediaKey = JSON.stringify([location.href, video.currentSrc, card?.dataset.awemeId]);
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : null;
  if (monitor !== null) {
    // The isolated world stays in the player tab when the toolbar popup closes.
    const canonicalId = location.pathname.match(/^\/video\/(\d+)/)?.[1] ||
      new URL(location.href).searchParams.get('modal_id') || card?.dataset.awemeId;
    let url = /^\d+$/.test(canonicalId || '') ? `https://www.douyin.com/video/${canonicalId}` : null;
    if (bili) {
      const id = location.pathname.match(/^\/video\/(BV[a-zA-Z0-9]+|av\d+)\/?$/)?.[1];
      const episode = location.pathname.match(/^\/bangumi\/play\/(ep\d+)\/?$/)?.[1];
      const part = new URL(location.href).searchParams.get('p');
      url = episode ? `${location.origin}/bangumi/play/${episode}` : id ? `${location.origin}/video/${id}/${part && /^\d+$/.test(part) && Number(part) > 1 ? `?p=${Number(part)}` : ''}` : null;
    }
    const stopAfter = monitor.stopKey === mediaKey;
    const previous = globalThis.tingDouyinMonitor;
    if (previous && (previous.video !== video || previous.key !== mediaKey || previous.auto !== monitor.auto || previous.stopAfter !== stopAfter)) {
      previous.stop();
      delete globalThis.tingDouyinMonitor;
    }
    if ((url || stopAfter || monitor.auto) && !globalThis.tingDouyinMonitor) {
      const events = new AbortController();
      const loop = video.loop;
      const source = video.currentSrc;
      const page = location.href;
      let last = -Infinity;
      function report(event) {
        if (page !== location.href || video.currentSrc !== source || !Number.isFinite(video.duration)) return;
        if (event.type === 'timeupdate' && performance.now() - last < 5000) return;
        last = performance.now();
        if (event.type === 'ended' && stopAfter) video.pause();
        chrome.runtime.sendMessage({ action: 'mediaEvent', ended: event.type === 'ended', stopped: stopAfter, url, page,
          time: video.currentTime, duration: video.duration }).catch(() => {});
      }
      for (const type of ['timeupdate', 'pause', 'seeked']) video.addEventListener(type, report, { signal: events.signal });
      document.addEventListener('ended', event => {
        if (event.target !== video || page !== location.href || video.currentSrc !== source) return;
        // When this queue owns the end action, do not also start the site's recommendation.
        if (monitor.auto || stopAfter) event.stopImmediatePropagation();
        report(event);
      }, { capture: true, signal: events.signal });
      window.addEventListener('pagehide', report, { signal: events.signal });
      if (monitor.auto || stopAfter) video.loop = false;
      globalThis.tingDouyinMonitor = { video, key: mediaKey, auto: monitor.auto, stopAfter, stop() {
        events.abort();
        if ((monitor.auto || stopAfter) && loop && !video.loop) video.loop = true;
      } };
    }
  }
  if (action === 'seek' || action === 'resume') {
    if (action === 'seek' && mediaKey !== seek?.key) throw new Error('视频已切换，请重新调整进度。');
    if (action === 'resume' && (!duration || !video.seekable.length)) return null;
    if (!duration || !Number.isFinite(seek.time)) throw new Error('当前视频无法调整进度。');
    const target = Math.max(0, Math.min(duration, seek.time));
    const ranges = video.seekable;
    if (!Array.from({ length: ranges.length }, (_, i) => target >= ranges.start(i) && target <= ranges.end(i)).some(Boolean))
      throw new Error('该位置暂时不可跳转。');
    video.currentTime = target;
  }
  if (volume !== null && action !== 'state') {
    video.volume = volume / 100;
    video.muted = volume === 0;
  }
  if (action === 'volume') return;
  if (action === 'pause') video.pause();
  else if (action === 'play' || action === 'resume') {
    if (volume !== 0) video.muted = false;
    try {
      await Promise.race([video.play(), new Promise((_, reject) => setTimeout(reject, 5000))]);
    } catch {
      return { error: '请在视频页点一次播放，再打开听万物。' };
    }
  }
  const title = (bili && document.querySelector('h1.video-title, h1')?.textContent.trim()) || card?.querySelector('[data-e2e="video-desc"]')?.textContent.trim()
    || navigator.mediaSession?.metadata?.title || video.title || document.title.replace(/\s*[-_]\s*(抖音|哔哩哔哩).*$/, '');
  const region = bili ? document : card || video.closest('[data-e2e="video-detail"], [data-e2e="player-container"]');
  function count(selector) {
    const text = region?.querySelector(selector)?.textContent.trim();
    return text?.match(/^[\d,]+(?:\.\d+)?\s*[万亿wW]?\+?$/)?.[0] ?? null;
  }
  const stats = bili ? {
    likes: count('.video-like-info'), comments: count('.total-reply, .reply-header .total'),
    saves: count('.video-fav-info'), shares: count('.video-share-info')
  } : {
    likes: count('[data-e2e="video-player-digg"], [data-e2e="like-count"]'),
    comments: count('[data-e2e="feed-comment-icon"], [data-e2e="comment-count"]'),
    saves: count('[data-e2e="video-player-collect"], [data-e2e="collect-count"]'),
    shares: count('[data-e2e="video-player-share"], [data-e2e="video-share-icon-container"], [data-e2e="share-count"]')
  };
  if (bili && stats.comments == null) {
    const comments = document.querySelector('bili-comments')?.shadowRoot;
    const header = comments?.querySelector('bili-comments-header-renderer')?.shadowRoot;
    const visibleCount = header?.querySelector('#count, .total, .count')?.textContent.trim();
    if (/^[\d,.]+[万亿]?\+?$/.test(visibleCount || '')) stats.comments = visibleCount;
  }
  return { title, stats, page: location.href, rate: video.playbackRate, playing: !video.paused && !video.ended && video.readyState >= 2, muted: video.muted || video.volume === 0,
    level: video.muted ? 0 : Math.round(video.volume * 100),
    timeline: { key: mediaKey, time: video.currentTime, duration, seekable: !!duration && video.seekable.length > 0 } };
}

async function waitForPage(tabId, url, func, args, ready) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    const episodeRedirect = /^https:\/\/www\.bilibili\.com\/video\//.test(url) && /^https:\/\/www\.bilibili\.com\/bangumi\/play\/ep\d+/.test(tab.url);
    if (tab.status === 'complete' && !tab.pendingUrl && (videoAddress(tab.url) === videoAddress(url) || episodeRedirect)) {
      const [frame] = await chrome.scripting.executeScript({ target: { tabId }, func, args });
      if (ready(frame.result)) return frame.result;
    }
    await new Promise(resolve => setTimeout(resolve, 450));
  }
  throw new Error('未读到页面内容，请检查后台标签页是否需要登录、验证或重新加载。');
}

async function searchVideos(term, session, windowId, sort) {
  const bili = session.platform === 'bilibili';
  const order = { '综合排序': 'totalrank', '最新发布': 'pubdate', '最多播放': 'click' };
  const url = bili ? `https://search.bilibili.com/video?keyword=${encodeURIComponent(term)}&order=${order[sort] || 'totalrank'}`
    : session.featured ? 'https://www.douyin.com/jingxuan' : `https://www.douyin.com/search/${encodeURIComponent(term)}?type=video`;
  const tabs = (await chrome.tabs.query({ windowId })).filter(tab =>
    /^https:\/\/(?:www\.douyin\.com|(?:search|www)\.bilibili\.com)\//.test(tab.pendingUrl || tab.url || ''));
  const address = tab => (tab.pendingUrl || tab.url).split('#')[0];
  const isSearchPage = tab => address(tab).startsWith('https://search.bilibili.com/') || new URL(address(tab)).pathname.startsWith('/search/');
  const remembered = tabs.find(tab => tab.id === session.searchTab && !tab.audible);
  const reusable = tabs.filter(tab => !tab.audible && tab.id !== session.playerTab);
  const helper = (remembered && remembered.id !== session.playerTab ? remembered : null) ||
    reusable.find(tab => tab.url?.endsWith('#ting-douyin-search')) ||
    reusable.find(tab => address(tab) === url) || reusable.find(tab => !tab.active && isSearchPage(tab)) ||
    reusable.find(isSearchPage);
  if (!tabs.some(tab => tab.id === session.playerTab)) {
    const candidates = tabs.filter(tab => tab.id !== helper?.id);
    session.playerTab = (candidates.find(tab => tab.audible) || candidates.find(tab => !isSearchPage(tab)))?.id;
  }
  const helperUrl = url + '#ting-douyin-search';
  // The fragment lets a new extension session reclaim its own restored channel tab.
  if (helper) {
    session.searchTab = helper.id;
    if (videoAddress(address(helper)) !== videoAddress(url)) await chrome.tabs.update(helper.id, { url: helperUrl });
  } else {
    session.searchTab = (await chrome.tabs.create({ url: helperUrl, windowId, active: false })).id;
  }
  const read = bili ? readBilibiliResults : session.featured ? readFeatured : readResults;
  const ready = r => r.items.length || r.login || r.verify || r.empty;
  let result = await waitForPage(session.searchTab, url, read, [], ready);
  if (result.verify) throw new Error('请在搜索标签页完成验证，再打开听万物点搜索。');
  if (!result.items.length && result.login) throw new Error('抖音要求登录。请在后台搜索页登录后重试。');
  if (!bili && !session.featured && (sort !== '综合排序' || (helper && address(helper) === url))) {
    const [frame] = await chrome.scripting.executeScript({
      target: { tabId: session.searchTab }, func: applySearchOrder, args: [sort]
    });
    if (!frame.result?.applied) throw new Error(frame.result?.error || '无法应用抖音排序。');
    result = await waitForPage(session.searchTab, url, readResults, [], r => r.items.length);
  }
  const items = result.items.map(queueItem);
  return session.featured ? items.filter(item => item.title.toLocaleLowerCase().includes(term.toLocaleLowerCase())) : items;
}
