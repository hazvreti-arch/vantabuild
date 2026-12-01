(() => {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const allowedFps = new Set(['24', '25', '30', '50', '60', '100', '120', '144', '240']);
  let inspected = null;
  let busy = false;
  let taskRequestBusy = false;
  let toastTimer = null;

  const csrf = () => window.VANTA?.csrf || '';

  function notify(message) {
    const toast = $('#toast');
    if (!toast) return;
    toast.textContent = String(message || 'işlem tamamlanamadı');
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3500);
  }

  async function request(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = { ...(options.headers || {}) };
    if (options.body) headers['Content-Type'] = 'application/json';
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) headers['X-CSRF-Token'] = csrf();

    let response;
    try {
      response = await fetch(url, {
        credentials: 'same-origin',
        ...options,
        method,
        headers
      });
    } catch (error) {
      throw new Error('sunucuya bağlanılamadı. internet bağlantısını kontrol et.');
    }

    const contentType = response.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : {};

    if (!response.ok) {
      throw new Error(data.error || `sunucu hatası (${response.status})`);
    }
    return data;
  }

  function formatSize(bytes) {
    const value = Number(bytes || 0);
    if (value <= 0) return '';
    const units = ['B', 'KB', 'MB', 'GB'];
    let amount = value;
    let index = 0;
    while (amount >= 1024 && index < units.length - 1) {
      amount /= 1024;
      index += 1;
    }
    return `${amount.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
  }

  function formatDuration(seconds) {
    const value = Number(seconds || 0);
    if (!value) return '';
    const minutes = Math.floor(value / 60);
    const remaining = Math.floor(value % 60);
    return `${minutes}:${String(remaining).padStart(2, '0')}`;
  }

  function setSelectOptions(select, options, selected) {
    if (!select) return;
    select.replaceChildren();
    options.forEach(option => {
      const element = document.createElement('option');
      element.value = option.value;
      element.textContent = option.label;
      select.append(element);
    });
    const available = options.some(option => option.value === String(selected));
    select.value = available ? String(selected) : (options[0]?.value || 'best');
  }

  function availableFps(quality) {
    if (!inspected || inspected.type === 'slideshow') return [];
    const caps = inspected.capabilities || {};
    const raw = quality === 'best'
      ? (caps.best || inspected.fps_options || [])
      : ((caps.qualities || {})[String(quality)] ||
        inspected.resolutions?.find(item => String(item.height) === String(quality))?.fps || []);
    return [...new Set(raw.map(value => String(Math.round(Number(value)))).filter(value => allowedFps.has(value)))]
      .sort((a, b) => Number(b) - Number(a));
  }

  function updateFpsOptions(preferred = 'best') {
    const fps = $('#fps');
    if (!fps) return;
    const values = availableFps($('#quality')?.value || 'best');
    const options = [{ value: 'best', label: 'kaynak FPS' }, ...values.map(value => ({ value, label: `${value} FPS` }))];
    setSelectOptions(fps, options, preferred);
    fps.disabled = !inspected || inspected.type === 'slideshow' || options.length <= 1;
  }

  function updateQualityOptions(preferred = 'best') {
    const quality = $('#quality');
    if (!quality) return;
    if (!inspected || inspected.type === 'slideshow') {
      setSelectOptions(quality, [{ value: 'best', label: 'en iyi mevcut kalite' }], 'best');
      quality.disabled = true;
      updateFpsOptions('best');
      return;
    }

    const caps = inspected.capabilities?.qualities || {};
    const heights = Object.keys(caps)
      .filter(height => Array.isArray(caps[height]) && caps[height].length)
      .map(Number)
      .filter(height => Number.isFinite(height) && height > 0)
      .sort((a, b) => b - a);

    const options = [{ value: 'best', label: 'en iyi mevcut kalite' }];
    heights.forEach(height => {
      const label = height >= 2160 ? `${height}p · ${height === 2160 ? '4K' : 'yüksek çözünürlük'}`
        : height >= 1440 ? `${height}p · 2K` : height >= 1080 ? `${height}p · Full HD`
          : `${height}p`;
      options.push({ value: String(height), label });
    });
    setSelectOptions(quality, options, preferred);
    quality.disabled = options.length <= 1;
    updateFpsOptions('best');
  }

  function renderInspection(result) {
    inspected = result;
    updateQualityOptions('best');

    const card = $('#sourceCard');
    const title = $('#sourceTitle');
    const details = $('#sourceDetails');
    const image = $('#sourceThumbnail');
    if (!card || !title || !details) return;

    title.textContent = result.title || 'bağlantı analiz edildi';
    const parts = [];
    if (result.channel) parts.push(result.channel);
    if (result.duration) parts.push(formatDuration(result.duration));
    if (result.type === 'slideshow' && result.image_count) parts.push(`${result.image_count} görsel`);
    if (result.resolutions?.length) parts.push(`${result.resolutions.length} çözünürlük seçeneği`);
    details.textContent = parts.join(' · ') || 'kaynak bilgisi alındı';

    if (result.thumbnail) {
      image.src = result.thumbnail;
      image.classList.remove('hidden');
      image.onerror = () => image.classList.add('hidden');
    } else {
      image.removeAttribute('src');
      image.classList.add('hidden');
    }
    card.classList.remove('hidden');

    const hint = $('#formatHint');
    if (result.type === 'slideshow') {
      hint.textContent = 'bu bağlantı görsel içerik. çözünürlük ve FPS seçimi bu kaynakta uygulanmıyor.';
    } else if (result.resolutions?.length) {
      hint.textContent = 'yalnızca bu kaynağın gerçekten sunduğu çözünürlük ve FPS seçenekleri gösteriliyor.';
    } else {
      hint.textContent = 'kaynak çözünürlük bilgisi vermedi. en iyi mevcut kalite seçeneğini kullan.';
    }
  }

  async function inspectSource() {
    const url = $('#urlInput')?.value.trim();
    if (!url) throw new Error('önce video bağlantısını yapıştır');
    const button = $('#inspectBtn');
    button.disabled = true;
    button.textContent = 'analiz ediliyor…';
    try {
      const result = await request('/api/inspect', {
        method: 'POST',
        body: JSON.stringify({ url })
      });
      renderInspection(result);
      notify('kalite seçenekleri hazır');
      return result;
    } finally {
      button.disabled = false;
      button.textContent = 'kaliteyi bul';
    }
  }

  function statusLabel(status) {
    return ({
      queued: 'sırada',
      running: 'indiriliyor',
      retrying: 'yeniden deneniyor',
      cancelling: 'iptal ediliyor',
      cancelled: 'iptal edildi',
      done: 'tamamlandı',
      error: 'hata'
    })[status] || status || 'bekliyor';
  }

  function taskActionButton(label, action, id, className = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.action = action;
    button.dataset.id = id;
    if (className) button.className = className;
    return button;
  }

  function renderTasks(data) {
    const container = $('#taskList');
    if (!container) return;
    const tasks = Array.isArray(data?.tasks) ? data.tasks : [];
    container.replaceChildren();

    if (!tasks.length) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.textContent = 'henüz indirme yok';
      container.append(empty);
      return;
    }

    tasks.forEach(task => {
      const item = document.createElement('article');
      item.className = 'task';
      item.dataset.status = task.status || '';

      const top = document.createElement('div');
      top.className = 'task-top';
      const left = document.createElement('div');
      left.style.minWidth = '0';

      const title = document.createElement('strong');
      title.className = 'task-title';
      title.textContent = task.title || task.filename || 'video indiriliyor';
      const url = document.createElement('span');
      url.className = 'task-url';
      url.textContent = task.url || '';
      left.append(title, url);

      const status = document.createElement('span');
      status.className = 'task-status';
      status.textContent = statusLabel(task.status);
      top.append(left, status);
      item.append(top);

      const progress = document.createElement('div');
      progress.className = 'progress';
      const fill = document.createElement('span');
      const percent = Math.max(0, Math.min(100, Number(task.progress || 0)));
      fill.style.width = `${percent}%`;
      progress.append(fill);
      if (['queued', 'running', 'retrying', 'cancelling'].includes(task.status)) item.append(progress);

      const meta = document.createElement('div');
      meta.className = 'task-meta';
      const metaParts = [];
      if (percent > 0 && task.status !== 'done') metaParts.push(`${percent.toFixed(1)}%`);
      if (task.resolution) metaParts.push(`${task.resolution}p`);
      if (task.fps) metaParts.push(`${Math.round(Number(task.fps))} FPS`);
      if (task.size_bytes) metaParts.push(formatSize(task.size_bytes));
      if (task.speed) metaParts.push(`${formatSize(task.speed)}/s`);
      if (task.eta) metaParts.push(`kalan ${Math.ceil(task.eta)} sn`);
      if (!metaParts.length && task.status === 'running') metaParts.push('kaynak hazırlanıyor…');
      meta.textContent = metaParts.join(' · ');
      if (meta.textContent) item.append(meta);

      if (task.error) {
        const error = document.createElement('div');
        error.className = 'task-error';
        error.textContent = task.error;
        item.append(error);
      }

      const actions = document.createElement('div');
      actions.className = 'task-actions';
      if (task.status === 'done' && task.filename) {
        const link = document.createElement('a');
        link.className = 'primary-link';
        link.href = `/download/${encodeURIComponent(task.filename)}`;
        link.textContent = 'dosyayı indir';
        actions.append(link);
      }
      if (['queued', 'running', 'retrying'].includes(task.status)) {
        actions.append(taskActionButton('iptal', 'cancel', task.id));
      }
      if (['error', 'cancelled'].includes(task.status)) {
        actions.append(taskActionButton('tekrar dene', 'retry', task.id, 'primary-link'));
      }
      if (['done', 'error', 'cancelled'].includes(task.status)) {
        actions.append(taskActionButton('kaldır', 'delete', task.id));
      }
      if (actions.childElementCount) item.append(actions);
      container.append(item);
    });
  }

  async function loadTasks() {
    if (taskRequestBusy) return;
    taskRequestBusy = true;
    try {
      const data = await request('/api/tasks');
      renderTasks(data);
    } finally {
      taskRequestBusy = false;
    }
  }

  async function submitDownload(event) {
    event.preventDefault();
    const url = $('#urlInput')?.value.trim();
    if (!url) {
      notify('önce video bağlantısını yapıştır');
      $('#urlInput')?.focus();
      return;
    }
    if (busy) return;
    busy = true;
    const button = $('#downloadBtn');
    const buttonText = $('#downloadBtnText');
    button.disabled = true;
    buttonText.textContent = 'kuyruğa ekleniyor…';
    try {
      const payload = {
        url,
        mode: $('#mode')?.value || 'video',
        quality: $('#quality')?.value || 'best',
        fps: $('#fps')?.value || 'best',
        preset: 'balanced',
        allow_fallback: false
      };
      await request('/api/download', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      await loadTasks();
      notify('indirme kuyruğa eklendi');
    } catch (error) {
      notify(error.message);
    } finally {
      busy = false;
      button.disabled = false;
      buttonText.textContent = 'videoyu indir';
    }
  }

  async function onTaskAction(event) {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const { action, id } = button.dataset;
    if (!id) return;
    button.disabled = true;
    try {
      if (action === 'cancel') {
        await request(`/api/tasks/${encodeURIComponent(id)}/cancel`, { method: 'POST' });
      } else if (action === 'retry') {
        await request(`/api/tasks/${encodeURIComponent(id)}/retry`, { method: 'POST' });
      } else if (action === 'delete') {
        await request(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      }
      await loadTasks();
    } catch (error) {
      notify(error.message);
    } finally {
      button.disabled = false;
    }
  }

  async function checkDependencies() {
    try {
      const data = await request('/api/health');
      const deps = data.dependencies || {};
      const missing = [];
      if (!deps.yt_dlp) missing.push('yt-dlp');
      if (!deps.ffmpeg) missing.push('FFmpeg');
      if (!deps.ffprobe) missing.push('ffprobe');
      const notice = $('#engineNotice');
      if (missing.length && notice) {
        notice.textContent = `sunucuda eksik bileşen: ${missing.join(', ')}. video birleştirme veya kalite doğrulama bu yüzden başarısız olabilir.`;
        notice.classList.remove('hidden');
      }
    } catch (_) {
      // Task/download APIs will show their own actionable errors.
    }
  }

  async function clearFinished() {
    const button = $('#clearDone');
    button.disabled = true;
    try {
      await request('/api/tasks/clear', { method: 'POST' });
      await loadTasks();
      notify('tamamlanan ve başarısız görevler temizlendi');
    } catch (error) {
      notify(error.message);
    } finally {
      button.disabled = false;
    }
  }

  function initialize() {
    $('#downloadForm')?.addEventListener('submit', submitDownload);
    $('#inspectBtn')?.addEventListener('click', () => inspectSource().catch(error => notify(error.message)));
    $('#taskList')?.addEventListener('click', onTaskAction);
    $('#clearDone')?.addEventListener('click', clearFinished);
    $('#quality')?.addEventListener('change', () => updateFpsOptions('best'));
    $('#urlInput')?.addEventListener('keydown', event => {
      if (event.key === 'Enter') {
        event.preventDefault();
        inspectSource().catch(error => notify(error.message));
      }
    });

    loadTasks().catch(error => notify(error.message));
    checkDependencies();
    setInterval(() => {
      if (!document.hidden) loadTasks().catch(() => {});
    }, 3500);
  }

  window.VANTA = { ...(window.VANTA || {}), request, inspect: inspectSource, loadTasks };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize, { once: true });
  } else {
    initialize();
  }
})();
