// Normalize old saved rows as well as newly read Douyin cards. Only consume a
// numeric prefix when it follows a recognizable timestamp.
function queueItem(item) {
  if (item.url?.startsWith('https://www.bilibili.com/')) return item;
  const raw = item.title.trim();
  const match = /^(?:合集\s+)?((?:\d{1,2}:)?\d{1,3}:\d{2})\s+([\d,.]+(?:[万亿wW])?)\s+([\s\S]+)$/.exec(raw);
  if (!match) return item;
  const title = match[3].split(/\n\s*@/)[0].trim();
  return { ...item, title, lengthLabel: match[1], likesLabel: match[2] };
}

const playerSites = ['https://www.douyin.com/*', 'https://www.bilibili.com/*'];
const playbackRates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3];
const durationChoices = ['不限', '不足1分', '1–5分', '5–20分', '20分以上'];
function durationResults(items, page) {
  const bucket = page?.duration || 0;
  if (!bucket) return items;
  return items.filter(item => {
    if (!/^(?:\d+:)?\d+:\d{2}$/.test(item.lengthLabel || '')) return false;
    const seconds = item.lengthLabel.split(':').reduce((total, n) => total * 60 + Number(n), 0);
    return bucket === (seconds < 60 ? 1 : seconds < 300 ? 2 : seconds < 1200 ? 3 : 4);
  });
}
function siteName(url) {
  return url?.startsWith('https://www.bilibili.com/') ? 'B站' : '抖音';
}

// Bilibili adds tracking parameters to video links; only the part number changes the media.
function videoAddress(raw) {
  if (!raw) return '';
  const url = new URL(raw);
  if (url.origin === 'https://search.bilibili.com' && url.pathname.replace(/\/$/, '') === '/video') {
    const params = new URLSearchParams({ keyword: url.searchParams.get('keyword') || '', order: url.searchParams.get('order') || 'totalrank' });
    return `${url.origin}/video?${params}`;
  }
  const bili = url.pathname.match(/^\/video\/(BV[a-zA-Z0-9]+|av\d+)\/?$/);
  if (url.origin === 'https://www.bilibili.com' && /^\/bangumi\/play\/ep\d+\/?$/.test(url.pathname)) return url.origin + url.pathname.replace(/\/$/, '');
  if (url.origin === 'https://www.bilibili.com' && bili) {
    const part = url.searchParams.get('p');
    return `${url.origin}/video/${bili[1]}/${part && /^\d+$/.test(part) && Number(part) > 1 ? `?p=${Number(part)}` : ''}`;
  }
  if (url.origin === 'https://www.douyin.com' && /^\/video\/\d+\/?$/.test(url.pathname)) return url.origin + url.pathname.replace(/\/$/, '');
  return raw.split('#')[0];
}
