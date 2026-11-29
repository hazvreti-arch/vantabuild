
(() => {
  'use strict';

  const $ = (selector, root = document) =>
    root.querySelector(selector);

  const $$ = (selector, root = document) =>
    [...root.querySelectorAll(selector)];

  const csrf = () =>
    $('meta[name="csrf-token"]')?.content ||
    $('input[name="csrf_token"]')?.value ||
    '';

  const notify = message => {
    const toast = $('#toast') || $('#notification');
    if (toast) {
      toast.textContent = message;
      toast.hidden = false;
    } else {
      console.info('[VANTA]', message);
    }
  };

  async function request(url, options = {}) {
    const headers = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      'X-CSRF-Token': csrf(),
      ...options.headers
    };

    const response = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || `HTTP ${response.status}`);
    }

    return data;
  }

  function getOptions() {
    return {
      mode: $('#downloadMode')?.value || 'video',
      quality: $('#quality')?.value || 'best',
      fps: $('#fps')?.value || 'best',
      preset:$('#enginePreset').value || 'balanced',
      allow_fallback: $('#allowFallback')?.checked || false
    };
  }

  async function inspect(url) {
    if (!url?.trim()) throw new Error('bağlantı gir');

    return request('/api/inspect', {
      method: 'POST',
      body: JSON.stringify({ url: url.trim() })
    });
  }

  async function download(url, overrides = {}) {
    if (!url?.trim()) throw new Error('bağlantı gir');

    return request('/api/download', {
      method: 'POST',
      body: JSON.stringify({
        url: url.trim(),
        ...getOptions(),
        ...overrides
      })
    });
  }

  async function batchDownload(urls, overrides = {}) {
    const uniqueUrls = [...new Set(
      urls.map(url => String(url).trim()).filter(Boolean)
    )];

    if (!uniqueUrls.length || uniqueUrls.length > 6) {
      throw new Error('1-6 farklı bağlantı gir');
    }

    return request('/api/download/batch', {
      method: 'POST',
      body: JSON.stringify({
        urls: uniqueUrls,
        ...getOptions(),
        ...overrides
      })
    });
  }

  async function loadTasks() {
    return request('/api/tasks');
  }

  async function loadAnalytics() {
    return request('/api/analytics');
  }

  async function loadPresets() {
    return request('/api/presets');
  }

  async function loadProfile() {
    return request('/api/me');
  }

  function mediaUrl(filename) {
    return '/media/' + encodeURIComponent(filename);
  }

  function downloadUrl(filename) {
    return '/download/' + encodeURIComponent(filename);
  }

  function connectTaskStream(onUpdate) {
    if (!('EventSource' in window)) return null;

    const stream = new EventSource('/api/tasks/stream');

    stream.onmessage = event => {
      try {
        const data = JSON.parse(event.data);
        document.dispatchEvent(
          new CustomEvent('vanta:tasks', { detail: data })
        );

        if (typeof onUpdate === 'function') {
          onUpdate(data);
        }
      } catch (error) {
        console.error('Görev verisi okunamadı:', error);
      }
    };

    stream.onerror = () => {
      console.warn('Görev bağlantısı yeniden kuruluyor.');
    };

    return stream;
  }

  function renderTasks(data) {
    const container = $('#taskList');
    if (!container || !Array.isArray(data?.tasks)) return;

    container.replaceChildren();

    for (const task of data.tasks) {
      const item = document.createElement('div');
      item.className = 'task-item';

      const title = document.createElement('span');
      title.textContent = task.filename || task.url || task.id || 'görev';

      const status = document.createElement('span');
      status.textContent = task.status || 'bekliyor';

      item.append(title, status);

      if (task.filename) {
        const link = document.createElement('a');
        link.href = downloadUrl(task.filename);
        link.textContent = 'indir';
        item.append(link);
      }

      container.append(item);
    }
  }

  document.addEventListener('submit', async event => {
    const form = event.target;

    if (form.matches('[data-vanta-inspect]')) {
      event.preventDefault();

      try {
        const url = $('#url', form)?.value || '';
        const result = await inspect(url);

        document.dispatchEvent(
          new CustomEvent('vanta:inspect', { detail: result })
        );

        notify('bağlantı incelendi');
      } catch (error) {
        notify(error.message);
      }
    }

    if (form.matches('[data-vanta-download]')) {
      event.preventDefault();

      try {
        const url = $('#url', form)?.value ||
          $('[name="url"]', form)?.value || '';

        await download(url);
        notify('indirme kuyruğa eklendi');
      } catch (error) {
        notify(error.message);
      }
    }

    if (form.matches('[data-vanta-batch]')) {
      event.preventDefault();

      try {
        const urls = ($('#batchUrls', form)?.value || '')
          .split(/\r?\n/);

        const result = await batchDownload(urls);
        notify(`${result.count || result.ids?.length || 0} görev eklendi`);
      } catch (error) {
        notify(error.message);
      }
    }
  });

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-vanta-action]');
    if (!button) return;

    try {
      switch (button.dataset.vantaAction) {
        case 'inspect':
          await inspect($('#url')?.value || '');
          notify('bağlantı incelendi');
          break;

        case 'download':
          await download($('#url')?.value || '');
          notify('indirme kuyruğa eklendi');
          break;

        case 'tasks':
          renderTasks(await loadTasks());
          break;

        case 'analytics': {
          const data = await loadAnalytics();
          document.dispatchEvent(
            new CustomEvent('vanta:analytics', { detail: data })
          );
          break;
        }

        case 'presets': {
          const data = await loadPresets();
          document.dispatchEvent(
            new CustomEvent('vanta:presets', { detail: data })
          );
          break;
        }

        case 'notifications':
          if ('Notification' in window) {
            await Notification.requestPermission();
          }
          break;
      }
    } catch (error) {
      notify(error.message);
    }
  });

  async function initialize() {
    connectTaskStream(renderTasks);

    try {
      const profile = await loadProfile();
      document.dispatchEvent(
        new CustomEvent('vanta:profile', { detail: profile })
      );
    } catch (error) {
      console.info('Oturum bilgisi alınamadı:', error.message);
    }
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/service-worker.js')
        .catch(error => console.warn('Service worker:', error));
    });
  }

  window.VANTA = {
    request,
    inspect,
    download,
    batchDownload,
    loadTasks,
    loadAnalytics,
    loadPresets,
    loadProfile,
    mediaUrl,
    downloadUrl,
    connectTaskStream
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize);
  } else {
    initialize();
  }

  document.dispatchEvent(new Event('vanta:ready'));
})();
    
