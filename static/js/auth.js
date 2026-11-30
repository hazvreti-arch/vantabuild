
(() => {
  'use strict';

  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  const message = document.getElementById('authMsg');

  function showMessage(text, success = false) {
    if (!message) return;
    message.textContent = text;
    message.style.color = success ? '#22c55e' : '#ef4444';
  }

  async function submitAuth(form, endpoint) {
    const button = form.querySelector('button');
    const data = Object.fromEntries(new FormData(form));

    button.disabled = true;
    button.textContent = 'Bekle...';

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(data)
      });

      const result = await response.json();

      if (!response.ok || !result.ok) {
        throw new Error(result.error || 'İşlem başarısız.');
      }

      showMessage('Başarılı! Yönlendiriliyorsun...', true);

      window.location.replace('/');

    } catch (error) {
      showMessage(error.message);
      button.disabled = false;
      button.textContent =
        endpoint.includes('login') ? 'Giriş yap' : 'Hesap oluştur';
    }
  }

  loginForm?.addEventListener('submit', event => {
    event.preventDefault();
    submitAuth(loginForm, '/auth/login');
  });

  registerForm?.addEventListener('submit', event => {
    event.preventDefault();
    submitAuth(registerForm, '/auth/register');
  });
})();
