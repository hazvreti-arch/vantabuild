
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const csrf = () =>
    $('meta[name="csrf-token"]')?.content ||
    $('input[name="csrf_token"]')?.value ||
    window.VANTA?.csrf ||
    '';

  const notify = message => {
    const toast = $('#toast');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('show');
    toast.hidden = false;
    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => {
      toast.classList.remove('show');
    }, 3500);
  };

  async function request(url, options = {}) {
    const headers = {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.method && options.method !== 'GET'
        ? { 'X-CSRF-Token': csrf() }
        : {}),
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

  function options() {
    return {
      mode: $('#mode')?.value || 'video',
      quality: $('#quality')?.value || 'best',
      fps: $('#fps')?.value || 'best',
      preset: $('#enginePreset')?.value || 'balanced',
      allow_fallback: $('#fallback')?.checked || false
    };
  }

  function getUrl() {
    return $('#urlInput')?.value?.trim() || '';
  }

  async function inspect(url = getUrl()) {
    if (!url) throw new Error('önce bağlantı gir');

    const result = await request('/api/inspect', {
      method: 'POST',
      body: JSON.stringify({ url })
    });

    const panel = $('#inspectPanel');
    if (panel) {
      panel.classList.remove('hidden');
      panel.replaceChildren();

      const title = document.createElement('b');
      title.textContent = result.title || 'Bağlantı analiz edildi';

      const detail = document.createElement('p');
      detail.textContent = [
        result.duration ? `Süre: ${result.duration}` : '',
        result.uploader ? `Kanal: ${result.uploader}` : '',
        result.formats ? `Format sayısı: ${result.formats.length}` : ''
      ].filter(Boolean).join(' · ');

      panel.append(title, detail);
    }

    document.dispatchEvent(
      new CustomEvent('vanta:inspect', { detail: result })
    );

    return result;
  }

  async function download(url = getUrl(), overrides = {}) {
    if (!url) throw new Error('önce bağlantı gir');

    const result = await request('/api/download', {
      method: 'POST',
      body: JSON.stringify({
        url,
        ...options(),
        ...overrides
      })
    });

    await loadTasks();
    notify('indirme kuyruğa eklendi');
    return result;
  }

  async function batchDownload(urls) {
    const unique = [...new Set(
      urls.map(x => String(x).trim()).filter(Boolean)
    )];

    if (!unique.length) throw new Error('bağlantı listesi boş');
    if (unique.length > 6) throw new Error('en fazla 6 bağlantı girebilirsin');

    const result = await request('/api/download/batch', {
      method: 'POST',
      body: JSON.stringify({
        urls: unique,
        ...options()
      })
    });

    await loadTasks();
    notify(`${result.count || unique.length} görev kuyruğa eklendi`);
    return result;
  }

  async function loadTasks() {
    const data = await request('/api/tasks');
    renderTasks(data);
    return data;
  }

  function renderTasks(data) {
    const container = $('#taskList');
    if (!container || !Array.isArray(data?.tasks)) return;

    container.replaceChildren();

    data.tasks.forEach(task => {
      const item = document.createElement('article');
      item.className = 'task-item';

      const title = document.createElement('span');
      title.className = 'task-title';
      title.textContent = task.filename || task.title || task.url || 'indirme görevi';

      const status = document.createElement('span');
      status.className = 'task-status';
      status.textContent = task.status || 'bekliyor';

      item.append(title, status);

      if (task.progress !== undefined) {
        const progress = document.createElement('progress');
        progress.max = 100;
        progress.value = Number(task.progress) || 0;
        item.append(progress);
      }

      if (task.filename && task.status === 'done') {
        const link = document.createElement('a');
        link.href = '/download/' + encodeURIComponent(task.filename);
        link.textContent = 'dosyayı indir';
        link.className = 'task-download';
        item.append(link);
      }

      if (task.status === 'queued' || task.status === 'running' ||
          task.status === 'retrying') {
        const cancel = document.createElement('button');
        cancel.type = 'button';
        cancel.textContent = 'iptal';
        cancel.addEventListener('click', async () => {
          try {
            await request(`/api/tasks/${encodeURIComponent(task.id)}/cancel`, {
              method: 'POST'
            });
            await loadTasks();
          } catch (e) {
            notify(e.message);
          }
        });
        item.append(cancel);
      }

      container.append(item);
    });

    const stats = data.stats || {};
    setText('#statTotal', stats.total);
    setText('#statDone', stats.done);
    setText('#statActive', stats.active);
    setText('#topQueue', `${stats.active || 0} active`);
    setText('#sideActive', stats.active || 0);

    document.dispatchEvent(
      new CustomEvent('vanta:tasks', { detail: data })
    );
  }

  function setText(selector, value) {
    const el = $(selector);
    if (el && value !== undefined) el.textContent = value;
  }

  async function loadAnalytics() {
    const data = await request('/api/analytics');
    document.dispatchEvent(
      new CustomEvent('vanta:analytics', { detail: data })
    );
    return data;
  }

  async function loadPresets() {
    const data = await request('/api/presets');
    renderPresets(data.presets || []);
    return data;
  }

  function renderPresets(presets) {
    const grid = $('#presetGrid');
    if (!grid) return;

    grid.replaceChildren();

    presets.forEach(preset => {
      const card = document.createElement('article');
      card.className = 'preset-card';

      const name = document.createElement('b');
      name.textContent = preset.name;

      const info = document.createElement('p');
      info.textContent = `${preset.mode} · ${preset.quality} · ${preset.fps} FPS`;

      const use = document.createElement('button');
      use.textContent = 'uygula';
      use.addEventListener('click', () => {
        if ($('#mode')) $('#mode').value = preset.mode;
        if ($('#quality')) $('#quality').value = preset.quality;
        if ($('#fps')) $('#fps').value = preset.fps;
        notify('preset uygulandı');
      });

      const remove = document.createElement('button');
      remove.textContent = 'sil';
      remove.addEventListener('click', async () => {
        try {
          await request(`/api/presets/${preset.id}`, { method: 'DELETE' });
          await loadPresets();
          notify('preset silindi');
        } catch (e) {
          notify(e.message);
        }
      });

      card.append(name, info, use, remove);
      grid.append(card);
    });
  }

  async function loadLibrary() {
    const data = await request('/api/storage/files');
    const grid = $('#libraryGrid');
    if (!grid) return data;

    grid.replaceChildren();

    data.files.forEach(file => {
      const card = document.createElement('article');
      card.className = 'library-item';

      const name = document.createElement('b');
      name.textContent = file.filename;

      const size = document.createElement('p');
      size.textContent = `${(file.size / 1024 / 1024).toFixed(2)} MB`;

      const link = document.createElement('a');
      link.href = '/download/' + encodeURIComponent(file.filename);
      link.textContent = 'indir';

      const remove = document.createElement('button');
      remove.textContent = 'sil';
      remove.addEventListener('click', async () => {
        if (!confirm('bu dosya silinsin mi?')) return;
        try {
          await request(`/api/storage/files/${encodeURIComponent(file.filename)}`, {
            method: 'DELETE'
          });
          await loadLibrary();
          notify('dosya silindi');
        } catch (e) {
          notify(e.message);
        }
      });

      card.append(name, size, link, remove);
      grid.append(card);
    });

    return data;
  }

  async function loadStorage() {
    const [summary, files] = await Promise.all([
      request('/api/storage'),
      request('/api/storage/files')
    ]);

    setText(
      '#storageSummary',
      `${summary.count || 0} dosya · ${(summary.library_bytes / 1024 / 1024).toFixed(2)} MB`
    );

    const container = $('#storageFiles');
    if (container) {
      container.replaceChildren();
      files.files.forEach(file => {
        const row = document.createElement('div');
        row.textContent = `${file.filename} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
        container.append(row);
      });
    }
  }

  async function saveSettings() {
    const data = {
      theme: $('#settingTheme')?.value || 'midnight',
      accent: $('#settingAccent')?.value || 'violet',
      default_mode: $('#settingMode')?.value || 'video',
      default_quality: $('#settingQuality')?.value || 'best',
      default_fps: $('#settingFps')?.value || 'best',
      notifications: $('#settingNotifications')?.checked ? 'on' : 'off'
    };

    await request('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(data)
    });

    notify('ayarlar kaydedildi');
  }

  async function createPreset(form) {
    const fd = new FormData(form);
    await request('/api/presets', {
      method: 'POST',
      body: JSON.stringify({
        name: fd.get('name'),
        mode: fd.get('mode'),
        quality: fd.get('quality'),
        fps: fd.get('fps')
      })
    });

    form.reset();
    await loadPresets();
    notify('preset oluşturuldu');
  }

  function connectTaskStream() {
    if (!('EventSource' in window)) return null;

    const stream = new EventSource('/api/tasks/stream');
    stream.onmessage = event => {
      try {
        renderTasks(JSON.parse(event.data));
      } catch (e) {
        console.warn('görev verisi okunamadı', e);
      }
    };

    stream.onerror = () => {
      console.warn('canlı görev bağlantısı yenileniyor');
    };

    return stream;
  }

  function switchView(name) {
    $$('.view').forEach(view => {
      view.classList.toggle('active', view.id === `view-${name}`);
    });

    $$('[data-view]').forEach(button => {
      button.classList.toggle('active', button.dataset.view === name);
    });

    if (name === 'downloads' || name === 'dashboard') loadTasks().catch(e => notify(e.message));
    if (name === 'library') loadLibrary().catch(e => notify(e.message));
    if (name === 'analytics') loadAnalytics().catch(e => notify(e.message));
    if (name === 'presets') loadPresets().catch(e => notify(e.message));
    if (name === 'settings') loadStorage().catch(e => notify(e.message));
  }

  async function initialize() {
    connectTaskStream();

    $$('[data-view]').forEach(button => {
      button.addEventListener('click', () => switchView(button.dataset.view));
    });

    $('#inspectBtn')?.addEventListener('click', async () => {
      try {
        await inspect();
        notify('bağlantı analiz edildi');
      } catch (e) {
        notify(e.message);
      }
    });

    $('#downloadBtn')?.addEventListener('click', async () => {
      try {
        await download();
      } catch (e) {
        notify(e.message);
      }
    });

    $('#batchDownloadBtn')?.addEventListener('click', async () => {
      try {
        const urls = ($('#batchUrls')?.value || '').split(/\r?\n/);
        await batchDownload(urls);
      } catch (e) {
        notify(e.message);
      }
    });

    $('#presetForm')?.addEventListener('submit', async event => {
      event.preventDefault();
      try {
        await createPreset(event.currentTarget);
      } catch (e) {
        notify(e.message);
      }
    });

    $('#saveSettings')?.addEventListener('click', () => {
      saveSettings().catch(e => notify(e.message));
    });

    $('#refreshLibrary')?.addEventListener('click', () => {
      loadLibrary().catch(e => notify(e.message));
    });

    $('#refreshStorage')?.addEventListener('click', () => {
      loadStorage().catch(e => notify(e.message));
    });

    $('#notifyBtn')?.addEventListener('click', async () => {
      if (!('Notification' in window)) {
        notify('tarayıcı bildirimleri desteklemiyor');
        return;
      }
      const result = await Notification.requestPermission();
      notify(`bildirim izni: ${result}`);
    });

    $('#logoutBtn')?.addEventListener('click', async () => {
      try {
        await request('/auth/logout', { method: 'POST' });
        location.href = '/';
      } catch (e) {
        notify(e.message);
      }
    });

    $('#clearDone')?.addEventListener('click', async () => {
      try {
        await request('/api/tasks/clear', { method: 'POST' });
        await loadTasks();
        notify('tamamlanan görevler temizlendi');
      } catch (e) {
        notify(e.message);
      }
    });

    $('#checkSystem')?.addEventListener('click', async () => {
      try {
        const data = await request('/api/health');
        setText('#systemInfo', JSON.stringify(data.dependencies || {}));
      } catch (e) {
        notify(e.message);
      }
    });

    $('#librarySearch')?.addEventListener('input', event => {
      const query = event.target.value.toLocaleLowerCase('tr');
      $$('#libraryGrid article').forEach(card => {
        card.hidden = !card.textContent.toLocaleLowerCase('tr').includes(query);
      });
    });

    try {
      await loadTasks();
      await request('/api/me');
    } catch (e) {
      notify(e.message);
    }
  }

  window.VANTA = {
    ...(window.VANTA || {}),
    request,
    inspect,
    download,
    batchDownload,
    loadTasks,
    loadAnalytics,
    loadPresets,
    loadLibrary,
    loadStorage,
    connectTaskStream
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize);
  } else {
    initialize();
  }
})();
    
