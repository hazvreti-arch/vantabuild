
(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const csrf = () =>
    $('meta[name="csrf-token"]')?.content ||
    $('input[name="csrf_token"]')?.value || '';

  async function api(url, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      'X-CSRF-Token': csrf(),
      ...(options.headers || {})
    };

    const response = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || `İstek başarısız: ${response.status}`);
    }

    return data;
  }

  function notify(message) {
    const box = $('#toast') || $('#notification');
    if (box) {
      box.textContent = message;
      box.hidden = false;
    } else {
      console.info('[VANTA]', message);
    }
  }

  function value(selector, fallback = '') {
    return $(selector)?.value ?? fallback;
  }

  function downloadUrl(url) {
    if (!url) return;
    window.location.href = url;
  }

  async function inspect(url) {
    if (!url.trim()) throw new Error('Bir bağlantı gir.');

    const result = await api('/api/inspect', {
      method: 'POST',
      body: JSON.stringify({ url })
    });

    document.dispatchEvent(
      new CustomEvent('vanta:inspect', { detail: result })
    );

    return result;
  }

  async function download(url, options = {}) {
    if (!url.trim()) throw new Error('Bir bağlantı gir.');

    return api('/api/download', {
      method: 'POST',
      body: JSON.stringify({
        url,
        mode: options.mode || value('#downloadMode', 'video'),
        quality: options.quality || value('#quality', 'best'),
        fps: options.fps || value('#fps', 'best'),
        preset: options.preset || value('#enginePreset', 'balanced'),
        allow_fallback: options.allow_fallback ?? false
      })
    });
  }

  async function batchDownload(urls, options = {}) {
    const list = [...new Set(
      urls.map(item => String(item).trim()).filter(Boolean)
    )];

    if (!list.length || list.length > 6) {
      throw new Error('1-6 farklı bağlantı gir.');
    }

    return api('/api/download/batch', {
      method: 'POST',
      body: JSON.stringify({
        urls: list,
        mode: options.mode || 'video',
        quality: options.quality || 'best',
        fps: options.fps || 'best',
        preset: options.preset || 'balanced',
        allow_fallback: options.allow_fallback ?? false
      })
    });
  }

  async function loadTasks() {
    return api('/api/tasks');
  }

  async function loadAnalytics() {
    return api('/api/analytics');
  }

  async function loadPresets() {
    return api('/api/presets');
  }

  function connectTaskStream() {
    if (!window.EventSource) return null;

    const stream = new EventSource('/api/tasks/stream');

    stream.onmessage = event => {
      try {
        const data = JSON.parse(event.data);
        document.dispatchEvent(
          new CustomEvent('vanta:tasks', { detail: data })
        );
      } catch (error) {
        console.error('Görev verisi okunamadı:', error);
      }
    };

    stream.onerror = () => {
      console.warn('Görev bağlantısı kesildi, yeniden bağlanılıyor.');
    };

    return stream;
  }

  document.addEventListener('submit', async event => {
    const form = event.target;

    if (form.matches('[data-vanta-inspect]')) {
      event.preventDefault();

      try {
        const result = await inspect(
          value('#url', $('[name="url"]', form)?.value || '')
        );
        notify('Bağlantı incelendi.');
        console.log(result);
      } catch (error) {
        notify(error.message);
      }
    }

    if (form.matches('[data-vanta-download]')) {
      event.preventDefault();

      try {
        const result = await download(
          value('#url', $('[name="url"]', form)?.value || '')
        );
        notify('İndirme görevi kuyruğa eklendi.');
        console.log(result);
      } catch (error) {
        notify(error.message);
      }
    }

    if (form.matches('[data-vanta-batch]')) {
      event.preventDefault();

      try {
        const urls = value('#batchUrls').split(/\r?\n/);
        const result = await batchDownload(urls);
        notify(`${result.count || result.ids?.length || 0} görev eklendi.`);
      } catch (error) {
        notify(error.message);
      }
    }
  });

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-vanta-action]');
    if (!button) return;

    const action = button.dataset.vantaAction;

    try {
      if (action === 'analytics') {
        console.log(await loadAnalytics());
      } else if (action === 'presets') {
        console.log(await loadPresets());
      } else if (action === 'tasks') {
        console.log(await loadTasks());
      } else if (action === 'download') {
        downloadUrl(button.dataset.url);
      } else if (action === 'notifications') {
        if ('Notification' in window) {
          await Notification.requestPermission();
        }
      }
    } catch (error) {
      notify(error.message);
    }
  });

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js')
        .catch(error => console.warn('Service worker:', error));
    });
  }

  window.VANTA = {
    api,
    inspect,
    download,
    batchDownload,
    loadTasks,
    loadAnalytics,
    loadPresets,
    downloadUrl,
    connectTaskStream
  };

  document.dispatchEvent(new Event('vanta:ready'));
})();
      
