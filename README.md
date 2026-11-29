# VANTA ULTRA PRO MAX V17

Flask tabanlı medya indirme ve medya yönetim arayüzü. Mobil tarayıcı ve Termux kullanımına göre hazırlanmıştır.

## Repo yapısı

```text
.
├── app.py
├── core/
│   ├── __init__.py
│   ├── auth.py
│   ├── config.py
│   ├── database.py
│   ├── engine.py
│   ├── security.py
│   ├── tasks.py
│   └── tiktok.py
├── templates/
├── static/
├── tests/
├── requirements.txt
├── Procfile
└── render.yaml
```

**Önemli:** `core` klasörünün tamamı repoda bulunmalı. Sadece `core/__init__.py` yüklemek `ModuleNotFoundError: No module named 'core.database'` hatasına neden olur. GitHub'a klasörün içindeki tüm `.py` dosyalarını ekle.

## Render ile deploy

1. Bu ZIP'i aç ve içindeki dosyaların tamamını yeni GitHub deposunun kök dizinine yükle. `app.py`, `core/`, `templates/` ve `static/` aynı seviyede olmalı.
2. Render'da **New + → Web Service** seçip GitHub deposunu bağla.
3. Runtime: Python. Build command: `pip install -r requirements.txt`.
4. Start command: `gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 180`.
5. Environment: `COOKIE_SECURE=true`. `VANTA_SECRET_KEY` için uzun, rastgele bir secret tanımla. `render.yaml` Blueprint ile oluşturursan bu ayarlar otomatik tanımlanır.

Gunicorn tek worker kullanır; indirme kuyruğu bellekte çalışan iş parçacıklarıyla yönetildiği için birden fazla worker aynı kuyruğu paylaşmaz.

## Yerel / Termux çalıştırma

```bash
pkg update -y
pkg install python ffmpeg -y
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
python app.py
```

Uygulama `core/config.py` içindeki yerel adres ve portta başlar. Tarayıcıdan terminalde yazan adresi aç.

## Kalıcı depolama uyarısı

Render'ın geçici dosya sistemi yeniden deploy veya instance değişiminde silinebilir. SQLite veritabanı ve indirilen medya dosyaları için kalıcı disk bağlamadan verilerin kalıcı olacağını varsayma. Ücretsiz Render servislerinde kalıcı disk seçeneği plan kısıtlarına tabi olabilir.

## Testler

```bash
python -m compileall -q .
python -m unittest discover -s tests -v
```

İlk kayıt olan hesap mevcut veritabanı boşsa yönetici rolü alır. Bu nedenle herkese açık serviste ilk kaydı tamamladıktan sonra kayıt endpoint'ini sınırlandırmayı veya kapatmayı değerlendir.
