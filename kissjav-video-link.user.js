// ==UserScript==
// @name         视频播放链接查看器
// @namespace    https://da-zheng-ge.github.io/video-link-inspector/
// @version      1.8.4
// @description  自动复制并可直接下载页面实际加载的 MP4 / M3U8 播放链接
// @match        https://kissjav.li/*
// @match        https://*.pornhub.com/*
// @match        https://*.tokyomotion.net/*
// @match        https://missav.ws/*
// @match        https://*.missav.ws/*
// @run-at       document-start
// @grant        GM_setClipboard
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_download
// @grant        GM_xmlhttpRequest
// @connect      kissjav.li
// @connect      www1.tubegifs.com
// @connect      surrit.com
// @connect      *
// @updateURL    https://da-zheng-ge.github.io/video-link-inspector/kissjav-video-link.user.js
// @downloadURL  https://da-zheng-ge.github.io/video-link-inspector/kissjav-video-link.user.js
// ==/UserScript==

(() => {
  'use strict';

  let latestUrl = '';
  let lastCopied = GM_getValue('lastCopiedVideoUrl', '');
  let isDownloading = false;
  const downloadKey = `downloadedVideoPage:${location.pathname}`;
  const isMediaUrl = (url) => /\.(?:m3u8|mp4|webm|mpd)(?:[/?#]|$)/i.test(url || '');
  const isPreviewUrl = (url) => /(?:^|[\/_-])(?:preview|sample|trailer|teaser)(?:[\/_?.-]|$)/i.test(url || '');

  function add(url, isDeclaredVideo = false) {
    if (typeof url === 'string' && !isPreviewUrl(url) && (isDeclaredVideo || isMediaUrl(url))) {
      const isNew = url !== latestUrl;
      if (!isNew) return;
      latestUrl = url;
      if (!isDownloading) refresh();
      if (isNew) copyAutomatically(url);
    }
  }

  function copyAutomatically(url) {
    if (url === lastCopied) return;
    lastCopied = url;
    GM_setValue('lastCopiedVideoUrl', url);
    GM_setClipboard(url);
    const notice = document.querySelector('#kissjav-video-link-panel .notice');
    if (notice) {
      notice.textContent = '已自动复制最新播放链接';
      setTimeout(() => { if (notice.textContent) notice.textContent = ''; }, 2500);
    }
  }

  const nativeFetch = window.fetch;
  window.fetch = function (...args) {
    add(typeof args[0] === 'string' ? args[0] : args[0]?.url);
    return nativeFetch.apply(this, args);
  };

  const nativeOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    add(url);
    return nativeOpen.call(this, method, url, ...rest);
  };

  try {
    new PerformanceObserver((list) => {
      list.getEntries().forEach((entry) => add(entry.name));
    }).observe({ type: 'resource', buffered: true });
  } catch (_) {}

  new MutationObserver((records) => {
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches?.('source')) {
          add(node.src, /^video\//i.test(node.type || ''));
        }
        node.querySelectorAll?.('source').forEach((source) => {
          add(source.src, /^video\//i.test(source.type || ''));
        });
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  function scan() {
    document.querySelectorAll('video').forEach((el) => {
      add(el.currentSrc);
      add(el.src);
    });
    document.querySelectorAll('source').forEach((el) => {
      const isVideo = /^video\//i.test(el.type || '');
      add(el.src, isVideo);
    });
    performance.getEntriesByType('resource').forEach((entry) => add(entry.name));
  }

  function fileBaseName() {
    const raw = document.querySelector('meta[property="og:title"]')?.content
      || document.querySelector('h1')?.textContent
      || document.title
      || location.pathname.split('/').filter(Boolean).pop();
    const cleaned = raw
      .replace(/\s*[-|–—]\s*KissJAV.*$/i, '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    return cleaned || 'kissjav-video';
  }

  function refresh() {
    const list = document.querySelector('#kissjav-video-link-panel .links');
    if (!list) return;
    list.replaceChildren();
    if (!latestUrl) {
      list.textContent = '点击网页中的播放按钮后，链接会显示在这里。';
      return;
    }
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;margin-top:7px';
    const input = document.createElement('input');
    input.value = latestUrl;
    input.readOnly = true;
    input.style.cssText = 'flex:1;min-width:0;padding:7px;color:#111!important;background:#fff!important;border:1px solid #aaa!important;border-radius:3px!important;font:14px system-ui!important';
    const copy = document.createElement('button');
    copy.textContent = '复制';
    copy.style.cssText = 'padding:6px 10px!important;color:#111!important;background:#fff!important;border:1px solid #aaa!important;border-radius:3px!important;font:14px system-ui!important;cursor:pointer!important';
    copy.onclick = () => {
      GM_setClipboard(latestUrl);
      copy.textContent = '已复制';
      setTimeout(() => { copy.textContent = '复制'; }, 1000);
    };
    const download = document.createElement('button');
    const alreadyDownloaded = GM_getValue(downloadKey, false);
    download.textContent = alreadyDownloaded ? '重新下载' : '下载';
    download.style.cssText = 'padding:6px 10px!important;color:#111!important;background:#fff!important;border:1px solid #aaa!important;border-radius:3px!important;font:14px system-ui!important;cursor:pointer!important';
    const progress = document.createElement('progress');
    progress.max = 100;
    progress.value = 0;
    progress.style.cssText = 'width:100%;height:12px;margin-top:7px;display:none';
    const status = document.createElement('div');
    status.style.cssText = 'margin-top:5px!important;color:#7ee787!important;font:13px/1.4 system-ui!important;line-height:1.4!important';
    if (alreadyDownloaded) status.textContent = '此页面的视频此前已下载，可重新下载。';
    download.onclick = () => {
      if (isDownloading) return;
      download.disabled = true;
      isDownloading = true;
      progress.style.display = 'block';
      progress.value = 0;
      status.textContent = '正在开始下载…';
      const extension = (latestUrl.match(/\.(mp4|webm|m3u8|mpd)(?:[/?#]|$)/i) || [, 'mp4'])[1];
      const name = `${fileBaseName()}.${extension}`;
      const updateProgress = (event) => {
        if (event.lengthComputable) {
          const percent = Math.round(event.loaded / event.total * 100);
          progress.value = percent;
          status.textContent = `下载中：${percent}%（${(event.loaded / 1048576).toFixed(1)} / ${(event.total / 1048576).toFixed(1)} MB）`;
        } else {
          status.textContent = `下载中：已下载 ${(event.loaded / 1048576).toFixed(1)} MB`;
        }
      };
      const markComplete = () => {
        isDownloading = false;
        GM_setValue(downloadKey, true);
        progress.value = 100;
        status.textContent = '下载完成';
        download.textContent = '已完成';
      };
      const markFailed = (reason) => {
        isDownloading = false;
        status.textContent = `下载失败：${reason || '未知错误'}`;
        download.textContent = '失败';
        download.disabled = false;
      };
      if (!isMediaUrl(latestUrl)) {
        GM_xmlhttpRequest({
          method: 'GET',
          url: latestUrl,
          responseType: 'blob',
          headers: { Referer: location.href },
          timeout: 120000,
          onprogress: updateProgress,
          onload: (response) => {
            if (response.status < 200 || response.status >= 300) return markFailed(`HTTP ${response.status}`);
            const blobUrl = URL.createObjectURL(response.response);
            const link = document.createElement('a');
            link.href = blobUrl;
            link.download = name;
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
            markComplete();
          },
          ontimeout: () => markFailed('超时'),
          onerror: (error) => markFailed(error?.error),
        });
      } else GM_download({
        url: latestUrl,
        name,
        saveAs: false,
        headers: { Referer: location.href },
        timeout: 120000,
        onprogress: updateProgress,
        onload: markComplete,
        ontimeout: () => markFailed('超时'),
        onerror: (error) => markFailed(error?.error),
      });
      download.textContent = '下载中';
    };
    row.append(input, copy, download);
    list.append(row);
    list.append(progress, status);
  }

  function mount() {
    if (document.getElementById('kissjav-video-link-panel')) return;
    const panel = document.createElement('section');
    panel.id = 'kissjav-video-link-panel';
    panel.style.cssText = 'position:fixed!important;right:16px!important;bottom:16px!important;z-index:2147483647!important;width:min(560px,calc(100vw - 32px))!important;max-height:40vh!important;overflow:auto!important;padding:10px!important;background:#151515ef!important;color:#fff!important;border:1px solid #777!important;border-radius:8px!important;font:13px/1.4 system-ui!important;line-height:1.4!important;box-sizing:border-box!important';
    panel.innerHTML = '<b style="font:700 16px/1.4 system-ui!important;color:#fff!important">视频播放链接</b><button class="scan" style="float:right;padding:6px 10px!important;color:#111!important;background:#fff!important;border:1px solid #aaa!important;border-radius:3px!important;font:14px system-ui!important;line-height:1.2!important;cursor:pointer!important">重新扫描</button><div class="notice" style="margin-top:5px!important;color:#7ee787!important;font:13px/1.4 system-ui!important"></div><div class="links" style="margin-top:8px!important;font:13px/1.4 system-ui!important"></div>';
    panel.querySelector('.scan').onclick = () => { scan(); refresh(); };
    document.body.append(panel);
    scan();
    refresh();
  }

  window.addEventListener('DOMContentLoaded', mount, { once: true });
})();
