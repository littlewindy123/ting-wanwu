const $ = id => document.getElementById(id);
const live = location.protocol === 'chrome-extension:';
document.documentElement.classList.toggle('popup', new URLSearchParams(location.search).has('popup'));
let windowId;
const library = [
  { title: '雨后散步', tag: '氛围 · 原创合成音', notes: [261.63, 329.63, 392, 493.88] },
  { title: '夜班电车', tag: '电子 · 原创合成音', notes: [220, 261.63, 329.63, 293.66] },
  { title: '午后的窗', tag: '轻音乐 · 原创合成音', notes: [349.23, 440, 523.25, 392] }
];
let items = live ? [] : library;
let results = [];
let resultsVisible = false;
let searchPage;
let filtersOpen = false;
function renderFilters() {
  $('filters').hidden = !searchPage;
  $('filters').disabled = busy;
  $('filters').setAttribute('aria-expanded', String(filtersOpen && !!searchPage));
  const box = $('filterBox');
  box.hidden = !searchPage || !filtersOpen;
  if (box.hidden) return;
  const groups = (searchPage.groups || []).filter(group => !group.name.includes('排序'));
  if (!groups.some(group => group.name.includes('时长'))) groups.push({
    local: true, name: '视频时长（已加载结果）', choices: durationChoices, selected: durationChoices[searchPage.duration || 0]
  });
  box.replaceChildren(...groups.map(group => {
    const row = document.createElement('div');
    const heading = document.createElement('strong');
    heading.textContent = group.name;
    row.append(heading);
    for (const [i, choice] of group.choices.entries()) {
      const button = document.createElement('button');
      button.textContent = choice;
      button.disabled = busy;
      button.setAttribute('aria-pressed', String(choice === group.selected));
      button.onclick = () => run(async () => {
        resultsVisible = true;
        await send(group.local ? 'durationFilter' : 'nativeFilter', { group: group.name, choice: group.local ? i : choice });
        $('list').scrollTop = 0;
      });
      row.append(button);
    }
    return row;
  }));
}
let platform = 'douyin';
let feedbackUntil = 0;
let historyEntries = [];
let historyOpen = false;
let historyFilter = '';
function showHistory() {
  const entries = historyEntries.filter(term => term.includes(historyFilter));
  $('history').hidden = !historyOpen || !entries.length;
  $('historyEntries').replaceChildren(...entries.map(term => {
    const chip = document.createElement('span');
    const choose = document.createElement('button');
    choose.type = 'button';
    choose.textContent = term;
    choose.title = term;
    choose.onclick = () => {
      $('query').value = term;
      document.querySelector('form').requestSubmit();
    };
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `删除搜索记录：${term}`);
    remove.onclick = () => run(async () => {
      await send('removeHistory', { term });
      $('query').focus();
    });
    chip.append(choose, remove);
    return chip;
  }));
}
let index = items.length ? 0 : -1;
let external;
let playing = false;
let busy = false;
let timer;
let audio;
let masterGain;
let timeline;
let dragTarget;
function selectedOrder() {
  return $('sort').querySelector('input:checked').value;
}
function showOrder(value = '综合排序') {
  for (const option of $('sort').elements) option.checked = option.value === value;
}
const progress = $('progress');
function clock(seconds) {
  if (!Number.isFinite(seconds)) return '--:--';
  const n = Math.floor(seconds);
  const minutes = Math.floor(n / 60);
  const hours = Math.floor(minutes / 60);
  return (hours ? `${hours}:${String(minutes % 60).padStart(2, '0')}` : minutes) + ':' + String(n % 60).padStart(2, '0');
}
function showTimeline() {
  if (dragTarget) return;
  progress.parentElement.hidden = !timeline;
  progress.disabled = busy || !timeline?.seekable;
  if (!timeline) return;
  progress.max = timeline.duration ?? 1;
  progress.value = timeline.time;
  $('elapsed').textContent = clock(timeline.time);
  $('duration').textContent = clock(timeline.duration);
  progress.setAttribute('aria-valuetext', `${clock(timeline.time)} / ${clock(timeline.duration)}`);
}
progress.onpointerdown = () => { dragTarget = timeline; };
progress.onpointercancel = progress.onblur = () => { dragTarget = null; showTimeline(); };
progress.onpointerup = () => { setTimeout(() => { dragTarget = null; showTimeline(); }, 0); };
progress.oninput = () => {
  $('elapsed').textContent = clock(progress.valueAsNumber);
  progress.setAttribute('aria-valuetext', $('elapsed').textContent);
};
progress.onchange = () => {
  const target = dragTarget || timeline;
  const time = progress.valueAsNumber;
  dragTarget = null;
  if (target) run(() => send('seek', { seek: { tabId: target.tabId, key: target.key, time } }));
};

function showVolume(value) {
  $('volume').value = value;
  $('level').textContent = `${value}%`;
}
$('volume').oninput = () => {
  const value = $('volume').valueAsNumber;
  showVolume(value);
  if (audio) masterGain.gain.setTargetAtTime(value / 100, audio.currentTime, .015);
};
$('volume').onchange = () => {
  if (live) chrome.runtime.sendMessage({ action: 'volume', windowId, volume: $('volume').valueAsNumber })
    .then(state => { if (state.error) $('status').textContent = state.error; })
    .catch(() => { $('status').textContent = '未保存音量，请重新打开听万物。'; });
};

function stopDemo() {
  clearInterval(timer);
  if (audio) audio.close();
  audio = null;
  playing = false;
}
async function startDemo() {
  stopDemo();
  audio = new AudioContext();
  masterGain = audio.createGain();
  masterGain.gain.value = $('volume').valueAsNumber / 100;
  masterGain.connect(audio.destination);
  await audio.resume();
  const notes = items[index].notes;
  let step = 0;
  function note() {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const now = audio.currentTime;
    tone.frequency.value = notes[step++ % notes.length];
    gain.gain.setValueAtTime(.0001, now);
    gain.gain.exponentialRampToValueAtTime(.1, now + .05);
    gain.gain.exponentialRampToValueAtTime(.0001, now + .8);
    tone.connect(gain).connect(masterGain);
    tone.start(now);
    tone.stop(now + .82);
  }
  note();
  timer = setInterval(note, 550);
  playing = true;
}

function render() {
  renderFilters();
  showTimeline();
  const track = external || items[index];
  if ($('title').textContent !== (track?.title || '等待选曲')) $('title').setAttribute('aria-expanded', 'false');
  $('title').textContent = track?.title || '等待选曲';
  $('source').textContent = track?.url ? siteName(track.url) : live ? '' : '本地试听';
  $('title').title = track?.title || '';
  $('number').textContent = external ? '网页播放' : track ? `${index + 1} / ${items.length}` : '—';
  $('number').disabled = busy || index < 0;
  $('auto').disabled = busy;
  $('rate').disabled = busy;
  $('stopAfter').disabled = busy || !timeline?.duration;
  $('resume').disabled = busy;
  $('count').textContent = items.length;
  const filtered = durationResults(results, searchPage);
  $('resultCount').textContent = searchPage?.duration ? `${filtered.length}/${results.length}` : results.length;
  $('queueView').setAttribute('aria-pressed', String(!resultsVisible));
  $('resultsView').setAttribute('aria-pressed', String(resultsVisible));
  $('deckState').textContent = playing ? '正在播放' : track ? '待播放' : '请选择视频';
  document.querySelector('.player').classList.toggle('playing', playing);
  $('play').setAttribute('aria-label', playing ? '暂停' : '播放');
  $('play').disabled = busy || !track;
  $('prev').disabled = busy || index <= 0;
  $('next').disabled = busy || index >= items.length - 1;
  document.querySelector('form button').disabled = busy;
  $('featured').disabled = busy;
  $('sort').disabled = busy || $('featured').checked;
  for (const button of $('platforms').children) button.disabled = busy;
  const entries = resultsVisible ? filtered : items;
  $('list').replaceChildren(...entries.map((item, i) => {
    const row = document.createElement(resultsVisible ? 'div' : 'button');
    row.className = resultsVisible ? 'item result' : 'item';
    row.disabled = busy;
    row.setAttribute('aria-current', String(!resultsVisible && index === i));
    const num = document.createElement('i');
    if (index === i && playing) {
      num.className = 'wave';
      num.append(...Array.from({ length: 3 }, () => document.createElement('b')));
    } else num.textContent = index === i ? 'Ⅱ' : String(i + 1).padStart(2, '0');
    num.setAttribute('aria-hidden', 'true');
    const name = document.createElement('strong');
    name.textContent = item.title;
    row.title = item.title;
    const text = document.createElement('div');
    text.append(name);
    const metadata = [item.url && siteName(item.url), item.lengthLabel, item.likesLabel && `${item.likesLabel} 赞`].filter(Boolean);
    if (metadata.length) {
      const details = document.createElement('small');
      details.textContent = metadata.join(' · ');
      text.append(details);
    }
    if (resultsVisible) {
      const actions = document.createElement('div');
      actions.className = 'result-actions';
      for (const [action, label] of [['playResult', '立即播放'], ['enqueue', '排到下一条']]) {
        const button = document.createElement('button');
        button.disabled = busy;
        button.textContent = label;
        button.onclick = () => run(async () => {
          if (live) await send(action, { resultUrl: item.url });
          else {
            items = [...items];
            items.splice(index + 1, 0, item);
            if (action === 'playResult') await select(index + 1);
          }
          if (action === 'playResult') resultsVisible = false;
        });
        actions.append(button);
      }
      row.append(text, actions);
    } else {
      row.append(num, text);
      row.onclick = () => run(() => select(i));
    }
    return row;
  }));
  if (searchPage) {
    const more = document.createElement('button');
    more.className = 'load-more';
    more.disabled = busy || (searchPage.end && resultsVisible);
    const grouped = searchPage.grouped && !searchPage.end;
    more.textContent = grouped ? '按抖音筛选补充一批' :
      resultsVisible ? searchPage.end ? '已显示全部结果' : '加载更多视频' : '继续找视频';
    more.onclick = () => run(async () => {
      const previous = new Set((resultsVisible ? filtered : items).map(item => item.url));
      resultsVisible = true;
      if (!searchPage.end) {
        $('status').textContent = '正在加载更多视频…';
        await send(grouped ? 'groupMore' : 'more');
      }
      render();
      const offset = durationResults(results, searchPage).findIndex(item => !previous.has(item.url));
      if (offset >= 0) $('list').children[offset]?.scrollIntoView({ block: 'nearest' });
    });
    $('list').append(more);
  }
}
async function run(task) {
  if (busy) return;
  busy = true;
  render();
  try { await task(); }
  catch (error) { $('status').textContent = error.message || '操作未完成，请重试。'; }
  finally { busy = false; render(); }
}
async function send(action, args = {}) {
  const state = await chrome.runtime.sendMessage({ action, windowId, ...args });
  if (!state || state.error) throw new Error(state?.error || '插件未响应，请重新打开听万物。');
  items = state.items.map(queueItem);
  results = (state.results || []).map(queueItem);
  searchPage = state.searchPage;
  if (!searchPage) filtersOpen = false;
  external = state.external;
  index = state.index;
  playing = !!state.playing;
  if (state.timeline || !['search','filter','platform','enqueue','more','groupMore','inspectFilters','nativeFilter','durationFilter'].includes(action)) timeline = state.timeline ? { ...state.timeline, tabId: state.playerTab } : null;
  showTimeline();
  $('openPlayer').hidden = !state.recovery;
  $('challenge').hidden = !state.challenge || state.platform === 'bilibili';
  if (action !== 'state' || Date.now() >= feedbackUntil) {
    $('status').textContent = /^(已连接.+播放器|正在播放|已暂停)$/.test(state.message) ? '' : state.message;
  }
  if (['enqueue','more','groupMore','nativeFilter','durationFilter','inspectFilters'].includes(action)) feedbackUntil = Date.now() + 4000;
  platform = state.platform || 'douyin';
  if (JSON.stringify(historyEntries) !== JSON.stringify(state.history)) {
    historyEntries = state.history || [];
    showHistory();
  }
  for (const button of $('platforms').children) button.setAttribute('aria-pressed', String(button.dataset.platform === platform));
  const bili = platform === 'bilibili';
  $('featured').parentElement.hidden = bili;
  const popular = $('sort').elements[2];
  popular.value = bili ? '最多播放' : '最多点赞';
  popular.setAttribute('aria-label', popular.value);
  popular.parentElement.title = popular.value;
  popular.nextElementSibling.textContent = bili ? '播放量' : '高赞';
  $('featured').checked = !!state.featured;
  $('auto').checked = !!state.auto;
  $('rate').textContent = `${state.rate}×`;
  $('rate').setAttribute('aria-label', `播放倍速，当前 ${state.rate} 倍`);
  for (const button of $('rates').children) button.setAttribute('aria-pressed', String(Number(button.value) === state.rate));
  $('stopAfter').setAttribute('aria-pressed', String(!!state.stopKey));
  const current = state.external || items[index];
  const resume = state.resume;
  $('resume').hidden = !resume || (current?.url === resume.url && timeline && Math.abs(timeline.time - resume.time) < 8);
  if (resume) {
    $('resume').textContent = `接着听 ${clock(resume.time)} · ${queueItem({ title: resume.title }).title}`;
    $('resume').title = $('resume').textContent;
  }
  if (action === 'resume') {
    $('query').value = state.term;
    showOrder(state.sort);
  }
  if (['search','filter','platform'].includes(action)) showOrder(state.sort);
  $('query').placeholder = state.featured ? '筛选当前加载的精选视频' : `搜索${bili ? 'B站' : '抖音'}视频`;
  $('stats').hidden = !(state.external || state.items[state.index]);
  for (const key of ['likes', 'comments', 'saves', 'shares']) $(key).textContent = state.stats?.[key] ?? '—';
  return state;
}
async function select(i) {
  index = i;
  playing = false;
  $('openPlayer').hidden = true;
  if (!live) {
    await startDemo();
    $('status').textContent = '正在播放本地试听音。';
    return;
  }
  $('status').textContent = '正在后台打开视频…';
  await send('select', { index: i });
}
$('openPlayer').onclick = () => run(() => send('open'));
$('openChallenge').onclick = () => run(() => send('openChallenge'));
$('checkChallenge').onclick = () => run(() => send('checkChallenge'));
$('number').onclick = () => {
  resultsVisible = false;
  render();
  const row = $('list').querySelector('[aria-current=true]');
  row?.scrollIntoView({ block: 'nearest' });
  row?.focus({ preventScroll: true });
};
$('queueView').onclick = () => { resultsVisible = false; render(); };
$('resultsView').onclick = () => { resultsVisible = true; render(); };
$('title').onclick = () => $('title').setAttribute('aria-expanded', String($('title').getAttribute('aria-expanded') !== 'true'));
$('stopAfter').onclick = () => run(() => send('stopAfter', {
  stopKey: $('stopAfter').getAttribute('aria-pressed') === 'true' ? null : timeline?.key
}));
$('resume').onclick = () => run(() => send('resume'));
$('auto').onchange = () => run(() => send('auto', { auto: $('auto').checked }));
$('prev').onclick = () => run(() => select(index - 1));
$('next').onclick = () => run(() => select(index + 1));
$('play').onclick = () => run(async () => {
  if (!live) {
    if (playing) stopDemo(); else await startDemo();
    $('status').textContent = playing ? '正在播放本地试听音。' : '已暂停';
  } else {
    await send(playing ? 'pause' : 'play');
  }
});
document.querySelector('form').onsubmit = event => {
  event.preventDefault();
  historyOpen = false;
  showHistory();
  run(async () => {
    const term = $('query').value.trim();
    if (live && !term && !$('featured').checked) throw new Error('请输入想搜索的视频关键词。');
    $('status').textContent = '正在搜索…';
    resultsVisible = true;
    if (live) return send('search', { term, sort: selectedOrder() });
    results = library.filter(t => (t.title + t.tag).includes(term));
    $('status').textContent = results.length ? '选择立即播放，或加入下一条。' : '没有匹配的试听曲目。';
  });
};
$('status').textContent = live ? '选择平台，搜索想听的视频。' : '试听版 · 试试搜索「雨后」，或点 ▶ 听一段。';
render();

// Playback can change in Douyin itself, including after Edge releases a delayed play request.
if (live) {
  $('filters').onclick = () => run(async () => {
    filtersOpen = !filtersOpen;
    if (filtersOpen) { resultsVisible = true; await send('inspectFilters'); }
  });
  $('query').onfocus = $('query').onclick = () => { historyFilter = ''; historyOpen = true; showHistory(); };
  $('query').oninput = () => { historyFilter = $('query').value.trim(); historyOpen = true; showHistory(); };
  document.addEventListener('pointerdown', event => {
    if (historyOpen && !event.target.closest('form, #history')) { historyOpen = false; showHistory(); }
  });
  document.querySelector('.search-box').addEventListener('focusout', event => {
    if (historyOpen && !event.currentTarget.contains(event.relatedTarget)) { historyOpen = false; showHistory(); }
  });
  document.querySelector('.search-box').addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('history').hidden) {
      event.preventDefault();
      $('query').focus();
      historyOpen = false;
      showHistory();
    }
  });
  $('clearHistory').onclick = () => run(async () => { await send('clearHistory'); $('query').focus(); });
  document.documentElement.classList.add('extension');
  $('mode').hidden = true;
  $('platforms').hidden = false;
  for (const button of $('platforms').children) button.onclick = () => {
    if (button.dataset.platform === platform) return;
    run(async () => {
      const term = $('query').value.trim();
      resultsVisible = !!term;
      await send('platform', { platform: button.dataset.platform, term, sort: '综合排序' });
    });
  };
  $('auto').parentElement.hidden = false;
  $('rate').hidden = false;
  function toggleRates(open) {
    $('rates').hidden = !open;
    $('rate').setAttribute('aria-expanded', String(open));
    if (open) ($('rates').querySelector('[aria-pressed=true]') || $('rates').firstElementChild).focus();
    else $('rate').focus();
  }
  $('rate').onclick = () => toggleRates($('rates').hidden);
  $('rates').onkeydown = event => { if (event.key === 'Escape') { event.preventDefault(); toggleRates(false); } };
  for (const value of playbackRates) {
    const button = document.createElement('button');
    button.value = value;
    button.textContent = `${value}×`;
    button.onclick = () => {
      toggleRates(false);
      run(() => send('rate', { rate: value }));
    };
    $('rates').append(button);
  }
  $('stopAfter').hidden = false;
  document.querySelector('.search-options').hidden = false;
  $('sort').onchange = () => {
    if ($('query').value.trim()) document.querySelector('form').requestSubmit();
  };
  $('featured').onchange = () => run(async () => {
    resultsVisible = true;
    $('status').textContent = '正在切换视频来源…';
    await send('filter', { featured: $('featured').checked, term: $('query').value.trim(), sort: selectedOrder() });
  });
  run(async () => {
    windowId = (await chrome.windows.getCurrent()).id;
    const state = await send('state');
    $('query').value = state.term;
    showOrder(state.sort);
    showVolume(state.level ?? state.volume ?? 10);
  });
  let sampling = false;
  setInterval(async () => {
    if (busy || sampling || document.hidden) return;
    sampling = true;
    try {
      const signature = () => JSON.stringify([index, playing, items, external, results, searchPage]);
      const before = signature();
      const state = await send('state');
      if (state.level != null && document.activeElement !== $('volume')) showVolume(state.level);
      if (!busy && signature() !== before) render();
    } catch { /* Edge may have dismissed the popup. */ }
    finally { sampling = false; }
  }, 1200);
}
