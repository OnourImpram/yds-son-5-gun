# YDS 90 yayınlama ve hesap kurulumu

YDS 90, tarayıcıda çalışan statik bir uygulamadır. Eğitim içeriği yayın alanından, doğrulanmış hesabın özel kayıtları Supabase üzerinden yüklenir. GitHub Pages için üretim giriş adresi [YDS 90 çalışma alanıdır](https://onourimpram.github.io/yds-son-5-gun/yds90/).

## Statik yayını hazırla

Depo kökünde Node.js 22 veya üzeriyle çalıştır:

```sh
npm run verify
```

Bu komut birim testlerini, statik derlemeyi ve ortaya çıkan paketin denetimini sırayla çalıştırır. `npm run build` mevcut `dist/` klasörünü yeniden oluşturur. Pakette platform, iki eski kitap sayfası, kullanılan genel eğitim verileri ve medya bulunur. Veritabanı kurulum dosyaları ve özel başlangıç kayıtları web paketine girmez. [Derleme betiği](../scripts/build.mjs) · [Yayın denetimi](../scripts/check-release.mjs)

| Yayın ortamı | Ayar |
| --- | --- |
| GitHub Pages | Mevcut proje sitesi depo kökünü sunar. Kök sayfa `./yds90/` yoluna yönlendirir. Proje yolundaki `/yds-son-5-gun/` ön ekini koru. |
| Cloudflare Pages | Depo kökünü seç. Derleme komutu `npm run build`, çıktı dizini `dist`, Node.js sürümü en az 22. Hazırlanan pakette `_headers` ve `_redirects` bulunur. |
| Yerel önizleme | `python3 -m http.server 8000 --directory dist` ile başlat ve `http://localhost:8000/yds90/` adresini aç. |

Önceki kitap `kitap.html` yolunda açılır. Özgün PDF yaklaşık 54,77 MiB olduğu için Cloudflare Pages’in 25 MiB tek dosya sınırını aşar. Derleme, bu dosyanın yoluna GitHub Pages’teki mevcut tam PDF’ye giden bir HTTP 302 yönlendirmesi ekler. Bu nedenle Cloudflare yayınında büyük PDF bağlantısı GitHub Pages’in erişilebilirliğine bağlıdır. [Özgün PDF](https://onourimpram.github.io/yds-son-5-gun/kitap/YDS_Son_5_Gun_Hazirlik_Kitabi.pdf)

## Veritabanı ve tarayıcı bağlantısı

Bu sürüm için ayrılmış Supabase projesinde hesap tabloları ve RPC işlevleri kurulmuştur. Yeni ve boş bir projeye kurulum yapılacaksa yetkili operatör önce temel şemayı, sonra profil ve ilerlemeyi aynı işlemde kaydeden işlevi uygular. Bu SQL dosyaları ilk kurulum içindir. [Temel hesap şeması](../backend/yds_accounts_v1.sql) · [Birlikte kaydetme işlevi](../backend/yds_save_pair_v1.sql)

Tarayıcı yapılandırması projenin genel hizmet adresini ve yayımlanabilir anahtarını içerir. Proje değişirse yapılandırmadaki adres ve anahtar ile `_headers` dosyasındaki `connect-src` adresini birlikte değiştir. Sunucu, oturum kimliğine göre kullanıcının kendi kaydına erişmesine izin verir. Yönetici erişimi için ayrıca sunucudaki rol kaydını denetler. Eşzamanlı güncellemelerde revizyon karşılaştırması eski bir sekmenin yeni veriyi ezmesini engeller. [İstemci yapılandırması](../yds90/config.js) · [Yayın başlıkları](../_headers) · [Yönetici rolü ve özel başlangıç profili](../backend/README.md)

## Üretim e-postasını etkinleştir

Yayın doğrulamasında mevcut doğrulanmış üyeler giriş yapabildi. **Yeni kayıt ve parola kurtarma için özel SMTP, üretim Site URL ve izinli dönüş adresleri henüz tamamlanmadı.** Bu akışlarda e-postanın alıcıya teslim edildiği gösterilmedi.

1. Supabase Auth’ta e-posta ve parola ile girişi ve e-posta doğrulamasını etkin tut. Denetlediğin gönderici adresini ve özel SMTP sağlayıcısını proje ayarlarında yapılandır. SMTP parolasını yalnızca hizmetin gizli ayarlarında sakla.
2. GitHub Pages ana yayınsa **Site URL** alanına `https://onourimpram.github.io/yds-son-5-gun/yds90/` gir. **Redirect URLs** listesine tam dönüş adresi `https://onourimpram.github.io/yds-son-5-gun/yds90/index.html` ekle. İstemci hem kayıt hem kurtarma için kendi konumundaki `index.html` adresini gönderir. Cloudflare alan adıyla da hesap açılacaksa o gerçek alan adının `/yds90/index.html` adresini izin listesine ayrıca ekle.
3. Erişebildiğin bir posta kutusunda yeni üyelik aç. Doğrulama bağlantısını isteği başlattığın tarayıcıda aç. Giriş yap, bir çalışma kaydet ve sayfayı yeniden yükleyerek kaydı kontrol et. Ardından parola yenileme bağlantısı iste, yeni parolayı belirle ve yeni parolayla tekrar giriş yap.
4. Hesap sahibinin özel başlangıç profilini sunucuda doğrulanmış oturuma bağlamak için ilgili kişi kendi adresiyle ilk doğrulanmış girişini tamamlar. Bu adım yayın kaydında hâlâ bekleniyor. Yönetici rolü ve kişisel kayıtlar sunucuda tutulur.

Özel yöneticinin bilgileri, gerçek kullanıcı profilleri, SMTP kimlik bilgileri ve yönetim anahtarları genel depoya veya tarayıcı paketine yazılmaz. [Hesap doğrulama uygulaması](../yds90/auth.js) · [Yapılan testler ve açık doğrulamalar](dogrulama.md)
