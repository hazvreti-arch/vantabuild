
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const state = {
    inspected: null,
    polling: false
  };

  const api = async (url, options = {}) => {
    const headers = {
      'Content-Type': 'application/json',
      'X-CSRF-Token': window.VANTA?.csrf || '',
      ...(options.headers || {})
    };

    let response;

    try {
      response = await fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers
      });
    } catch {
      throw new Error('Sunucuya bağlanılamadı. Render servisini kontrol et.');
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.ok === false) {
      throw new Error(data.error || `Sunucu hatası: ${response.status}`);
    }

    return data;
  };

  const notify = (message) => {
    const toast = $('toast');
    if (!toast) return;

    toast.textContent = message;
    toast.style.display = 'block';

    clearTimeout(notify.timer);
    notify.timer = setTimeout(() => {
      toast.style.display = 'none';
    }, 3500);
  };

  const setNotice = (message, error = false) => {
    const notice = $('engineNotice');
    if (!notice) return;

    notice.textContent = message;
    notice.classList.toggle('hidden', !message);
    notice.style.color = error ? '#ff7777' : '';
  };

  const setLoading = (button, loading, text) => {
    if (!button) return;

    button.disabled = loading;

    const span = button.querySelector('span');
    if (span && text) span.textContent = text;
  };

  const escapeHTML = (value) => String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    })[char]
  );

  const formatBytes = (bytes) => {
    const n = Number(bytes || 0);
    if (!n) return 'boyut bilinmiyor';

    const units = ['B', 'KB', 'MB', 'GB'];
    const index = Math.min(
      Math.floor(Math.log(n) / Math.log(1024)),
      units.length - 1
    );

    return `${(n / Math.pow(1024, index)).toFixed(1)} ${units[index]}`;
  };

  const formatDuration = (seconds) => {
    const n = Number(seconds || 0);
    if (!n) return '';

    const minutes = Math.floor(n / 60);
    const remaining = Math.floor(n % 60);

    return `${minutes}:${String(remaining).padStart(2, '0')}`;
  };

  const populateSelect = (select, values, labelSuffix = '') => {
    if (!select) return;

    const previous = select.value;
    select.innerHTML = '';

    const best = document.createElement('option');
    best.value = 'best';
    best.textContent = labelSuffix === ' FPS'
      ? 'Kaynak FPS'
      : 'En iyi mevcut';

    select.appendChild(best);

    [...new Set(values)]
      .filter(Boolean)
      .sort((a, b) => Number(b) - Number(a))
      .forEach((value) => {
        const option = document.createElement('option');
        option.value = String(value);
        option.textContent = `${value}${labelSuffix}`;
        select.appendChild(option);
      });

    if ([...select.options].some((o) => o.value === previous)) {
      select.value = previous;
    }
  };

  const showSource = (data) => {
    const card = $('sourceCard');
    if (!card) return;

    card.classList.remove('hidden');

    if ($('sourceTitle')) {
      $('sourceTitle').textContent = data.title || 'Medya';
    }

    const details = [
      data.channel,
      formatDuration(data.duration),
      data.height ? `${data.height}p` : ''
    ].filter(Boolean);

    if ($('sourceDetails')) {
      $('sourceDetails').textContent = details.join(' · ');
    }

    const image = $('sourceThumbnail');

    if (image) {
      if (data.thumbnail) {
        image.src = data.thumbnail;
        image.classList.remove('hidden');
      } else {
        image.removeAttribute('src');
        image.classList.add('hidden');
      }
    }
  };

  const inspectMedia = async () => {
    const input = $('urlInput');
    const button = $('inspectBtn');
    const url = input?.value.trim();

    if (!url) {
      notify('önce bağlantıyı yapıştır');
      return;
    }

    setLoading(button, true, 'Analiz ediliyor...');
    setNotice('');

    try {
      const data = await api('/api/inspect', {
        method: 'POST',
        body: JSON.stringify({ url })
      });

      state.inspected = data;
      showSource(data);

      const capabilities = data.capabilities || {};
      const qualityValues = Object.keys(capabilities.qualities || {})
        .filter((value) => {
          return (capabilities.qualities[value] || []).length > 0;
        });

      populateSelect($('quality'), qualityValues);

      const selectedQuality = $('quality')?.value || 'best';
      const fpsValues = selectedQuality === 'best'
        ? (capabilities.best || [])
        : (capabilities.qualities?.[selectedQuality] || []);

      populateSelect($('fps'), fpsValues, ' FPS');

      if ($('formatHint')) {
        $('formatHint').textContent =
          `${qualityValues.length} farklı kalite seçeneği bulundu.`;
      }

      notify('analiz tamamlandı');
    } catch (error) {
      state.inspected = null;
      setNotice(error.message, true);
      notify(error.message);
    } finally {
      setLoading(button, false, 'Analiz et');
    }
  };

  const submitDownload = async () => {
    const button = $('downloadBtn');
    const url = $('urlInput')?.value.trim();

    if (!url) {
      notify('bağlantı girmedin');
      return;
    }

    const mode = $('mode')?.value || 'video';
    const quality = $('quality')?.value || 'best';
    const fps = $('fps')?.value || 'best';

    setLoading(button, true, 'Kuyruğa ekleniyor...');
    setNotice('');

    try {
      const data = await api('/api/download', {
        method: 'POST',
        body: JSON.stringify({
          url,
          mode,
          quality,
          fps,
          preset: 'balanced',
          allow_fallback: false
        })
      });

      notify(`indirme kuyruğa eklendi · ${data.id || ''}`);
      await loadTasks();
    } catch (error) {
      setNotice(error.message, true);
      notify(error.message);
    } finally {
      setLoading(button, false, 'İNDİRMEYİ BAŞLAT ↗');
    }
  };

  const renderTasks = (tasks) => {
    const list = $('taskList');
    if (!list) return;

    if (!Array.isArray(tasks) || tasks.length === 0) {
      list.innerHTML = '<p class="hint">henüz indirme yok</p>';
      return;
    }

    list.innerHTML = tasks.map((task) => {
      const status = task.status || 'queued';
      const progress = Math.max(
        0,
        Math.min(100, Number(task.progress || 0))
      );

      const title = escapeHTML(task.title || task.url || 'Medya');
      const error = escapeHTML(task.error || '');
      const id = escapeHTML(task.id || '');
      const filename = task.filename
        ? encodeURIComponent(task.filename)
        : '';

      let action = '';

      if (status === 'done' && filename) {
        action = `<a class="task-action" href="/download/${filename}">indir</a>`;
      } else if (['error', 'cancelled'].includes(status)) {
        action = `<button type="button" data-retry="${id}">tekrar dene</button>`;
      } else if (['queued', 'running', 'retrying'].includes(status)) {
        action = `<button type="button" data-cancel="${id}">iptal</button>`;
      }

      return `
        <article class="task-item">
          <div class="task-info">
            <strong>${title}</strong>
            <small>${escapeHTML(status)} · ${progress.toFixed(0)}%</small>
            ${error ? `<p class="task-error">${error}</p>` : ''}
          </div>
          <div class="task-progress">
            <div style="width:${progress}%"></div>
          </div>
          <div class="task-actions">${action}</div>
        </article>
      `;
    }).join('');
  };

  const loadTasks = async () => {
    try {
      const data = await api('/api/tasks', {
        method: 'GET',
        headers: {}
      });

      renderTasks(data.tasks || []);
    } catch (error) {
      setNotice(error.message, true);
    }
  };

  const cancelTask = async (id) => {
    try {
      await api(`/api/tasks/${encodeURIComponent(id)}/cancel`, {
        method: 'POST',
        body: JSON.stringify({})
      });

      notify('görev iptal edildi');
      await loadTasks();
    } catch (error) {
      notify(error.message);
    }
  };

  const retryTask = async (id) => {
    try {
      await api(`/api/tasks/${encodeURIComponent(id)}/retry`, {
        method: 'POST',
        body: JSON.stringify({})
      });

      notify('görev yeniden kuyruğa eklendi');
      await loadTasks();
    } catch (error) {
      notify(error.message);
    }
  };

  const clearTasks = async () => {
    try {
      await api('/api/tasks/clear', {
        method: 'POST',
        body: JSON.stringify({})
      });

      notify('tamamlanan görevler temizlendi');
      await loadTasks();
    } catch (error) {
      notify(error.message);
    }
  };

  const init = () => {
    $('inspectBtn')?.addEventListener('click', inspectMedia);
    $('downloadBtn')?.addEventListener('click', (event) => {
      event.preventDefault();
      submitDownload();
    });

    $('clearDone')?.addEventListener('click', clearTasks);

    $('quality')?.addEventListener('change', () => {
      const capabilities = state.inspected?.capabilities;
      if (!capabilities) return;

      const quality = $('quality').value;
      const fps = quality === 'best'
        ? (capabilities.best || [])
        : (capabilities.qualities?.[quality] || []);

      populateSelect($('fps'), fps, ' FPS');
    });

    $('mode')?.addEventListener('change', () => {
      const buttonText = $('downloadBtn')?.querySelector('span');
      if (buttonText) {
        buttonText.textContent = $('mode').value === 'audio'
          ? 'SESİ İNDİR'
          : 'İNDİRMEYİ BAŞLAT ↗';
      }
    });

    $('taskList')?.addEventListener('click', (event) => {
      const retry = event.target.closest('[data-retry]');
      const cancel = event.target.closest('[data-cancel]');

      if (retry) retryTask(retry.dataset.retry);
      if (cancel) cancelTask(cancel.dataset.cancel);
    });

    $('urlInput')?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        inspectMedia();
      }
    });

    loadTasks();

    if (!state.polling) {
      state.polling = true;
      setInterval(loadTasks, 4000);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
    
