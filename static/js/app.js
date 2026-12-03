
(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);

  const state = {
    polling: false,
    activeDownloads: new Set(),
    autoDownloaded: new Set()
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

  const startBrowserDownload = (filename, id) => {
    if (!filename || !id || state.autoDownloaded.has(id)) return;

    state.autoDownloaded.add(id);

    const link = document.createElement('a');
    link.href = `/download/${encodeURIComponent(filename)}`;
    link.download = filename;
    link.rel = 'noopener';

    document.body.appendChild(link);
    link.click();
    link.remove();

    notify('indirme tamamlandı · dosya indiriliyor');
  };

  const submitDownload = async () => {
    const button = $('downloadBtn');
    const input = $('urlInput');
    const url = input?.value.trim();

    if (!url) {
      notify('önce medya bağlantısını yapıştır');
      input?.focus();
      return;
    }

    if (!/^https?:\/\//i.test(url)) {
      notify('geçerli bir bağlantı gir');
      return;
    }

    button.disabled = true;
    button.textContent = 'İŞLEM BAŞLATILIYOR...';
    setNotice('bağlantı arka planda inceleniyor...');

    try {
      const data = await api('/api/download', {
        method: 'POST',
        body: JSON.stringify({
          url,
          mode: 'video',

          // Sabit çözünürlük yok.
          // Kaynağın sunduğu en iyi video ve ses seçilir.
          quality: 'best',
          fps: 'best',

          // Hızlı indirme profili.
          preset: 'fast',

          // Sabit kaliteye zorlamadığımız için çözünürlük
          // düşürme veya belirli bir kaliteyi dayatma yok.
          allow_fallback: false
        })
      });

      if (!data.id) {
        throw new Error('Sunucu görev kimliği döndürmedi.');
      }

      state.activeDownloads.add(String(data.id));

      input.value = '';
      setNotice('kaynak analiz ediliyor ve uygun en iyi kalite hazırlanıyor...');
      notify('indirme göreve eklendi');

      await loadTasks();
    } catch (error) {
      setNotice(error.message, true);
      notify(error.message);
    } finally {
      button.disabled = false;
      button.textContent = 'İNDİRMEYİ BAŞLAT ↗';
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
      const filename = task.filename || '';

      let action = '';

      if (status === 'done' && filename) {
        action = `<a class="task-action" href="/download/${encodeURIComponent(filename)}">tekrar indir</a>`;
      } else if (['error', 'cancelled'].includes(status)) {
        action = `<button type="button" data-retry="${id}">tekrar dene</button>`;
      } else if (['queued', 'running', 'retrying', 'cancelling'].includes(status)) {
        action = `<button type="button" data-cancel="${id}">iptal</button>`;
      }

      let statusText = status;

      if (status === 'queued') {
        statusText = 'kuyrukta';
      } else if (status === 'running' && progress === 0) {
        statusText = 'kaynak analiz ediliyor';
      } else if (status === 'running') {
        statusText = 'indiriliyor';
      } else if (status === 'retrying') {
        statusText = 'yeniden deneniyor';
      } else if (status === 'cancelling') {
        statusText = 'iptal ediliyor';
      } else if (status === 'done') {
        statusText = 'tamamlandı';
      } else if (status === 'error') {
        statusText = 'hata';
      } else if (status === 'cancelled') {
        statusText = 'iptal edildi';
      }

      return `
        <article class="task-item">
          <div class="task-info">
            <strong>${title}</strong>
            <small>${statusText} · ${progress.toFixed(0)}%</small>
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

      const tasks = data.tasks || [];

      for (const task of tasks) {
        const id = String(task.id || '');

        if (
          id &&
          task.status === 'done' &&
          task.filename &&
          state.activeDownloads.has(id) &&
          !state.autoDownloaded.has(id)
        ) {
          startBrowserDownload(task.filename, id);
          state.activeDownloads.delete(id);
        }

        if (
          id &&
          ['error', 'cancelled'].includes(task.status)
        ) {
          state.activeDownloads.delete(id);
        }
      }

      renderTasks(tasks);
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

      state.activeDownloads.delete(String(id));
      notify('görev iptal edildi');

      await loadTasks();
    } catch (error) {
      notify(error.message);
    }
  };

  const retryTask = async (id) => {
    try {
      const data = await api(`/api/tasks/${encodeURIComponent(id)}/retry`, {
        method: 'POST',
        body: JSON.stringify({})
      });

      if (data.id) {
        state.activeDownloads.add(String(data.id));
      }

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
    $('downloadBtn')?.addEventListener('click', submitDownload);

    $('urlInput')?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        submitDownload();
      }
    });

    $('clearDone')?.addEventListener('click', clearTasks);

    $('taskList')?.addEventListener('click', (event) => {
      const retry = event.target.closest('[data-retry]');
      const cancel = event.target.closest('[data-cancel]');

      if (retry) retryTask(retry.dataset.retry);
      if (cancel) cancelTask(cancel.dataset.cancel);
    });

    loadTasks();

    if (!state.polling) {
      state.polling = true;
      setInterval(loadTasks, 3000);
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
