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
| Cloudflare Pages | Depo kökünü seç. Derleme komutu `npm run verify`, çıktı dizini `dist`, Node.js sürümü en az 22. Hazırlanan pakette `_headers` ve `_redirects` bulunur. |
| Yerel önizleme | `python3 -m http.server 8000 --directory dist` ile başlat ve `http://localhost:8000/yds90/` adresini aç. |

Önceki kitap `kitap.html` yolunda açılır. Özgün PDF yaklaşık 54,77 MiB olduğu için Cloudflare Pages’in 25 MiB tek dosya sınırını aşar. Derleme, bu dosyanın yoluna GitHub Pages’teki mevcut tam PDF’ye giden bir HTTP 302 yönlendirmesi ekler. Bu nedenle Cloudflare yayınında büyük PDF bağlantısı GitHub Pages’in erişilebilirliğine bağlıdır. [Özgün PDF](https://onourimpram.github.io/yds-son-5-gun/kitap/YDS_Son_5_Gun_Hazirlik_Kitabi.pdf)

## Canlı tarayıcı kontrolü

[Tarayıcı doğrulama iş akışı](../.github/workflows/browser-verify.yml), ana daldaki uygulama, içerik veya tarayıcı testi değişikliklerinde çalışır. Önce depodaki çevrimdışı paket kimliğinin yayında görünmesini bekler. Ardından temiz Chromium bağlamlarıyla [kullanıcı akışlarını](../scripts/browser-smoke.mjs) sınar. Gerçek hesap, parola veya özel kullanıcı verisi kullanmaz. Sonuç ve ekran görüntüleri GitHub Actions içinde 30 gün saklanır. İş akışı Actions ekranından elle de başlatılabilir. [Son doğrulama kaydı](dogrulama.md)

Pull request açıldığında aynı senaryolar [yayın öncesi doğrulamada](../.github/workflows/verify.yml) derlenmiş `dist` klasörüne karşı da çalışır. Geçici sunucu yalnız `127.0.0.1` üzerinde açılır. Böylece teklif edilen sürüm gerçek Chromium ile, ana dal ve canlı site değiştirilmeden sınanır. Kontrolün geçmesi üretim e-posta teslimini veya kullanıcı hesabı açılışını doğrulamaz.

## Veritabanı ve tarayıcı bağlantısı

Bu sürüm için ayrılmış Supabase projesinde hesap tabloları ve RPC işlevleri kurulmuştur. Yeni ve boş bir projeye kurulum yapılacaksa yetkili operatör önce temel şemayı, sonra profil ve ilerlemeyi aynı işlemde kaydeden işlevi uygular. Bu SQL dosyaları ilk kurulum içindir. [Temel hesap şeması](../backend/yds_accounts_v1.sql) · [Birlikte kaydetme işlevi](../backend/yds_save_pair_v1.sql)

Tarayıcı yapılandırması projenin genel hizmet adresini ve yayımlanabilir anahtarını içerir. Proje değişirse yapılandırmadaki adres ve anahtarı, `_headers` içindeki `connect-src` adresini ve `yds90/index.html` içindeki Content Security Policy adresini birlikte değiştir. GitHub Pages `_headers` dosyasını uygulamadığından uygulama belgesinde de bir güvenlik politikası bulunur. Sunucu, oturum kimliğine göre kullanıcının kendi kaydına erişmesine izin verir. Yönetici erişimi için ayrıca sunucudaki rol kaydını denetler. Eşzamanlı güncellemelerde revizyon karşılaştırması eski bir sekmenin yeni veriyi ezmesini engeller. [İstemci yapılandırması](../yds90/config.js) · [Yayın başlıkları](../_headers) · [Yönetici rolü ve özel başlangıç profili](../backend/README.md)

## Uygulama kurulumu ve çevrimdışı paket

Manifestin `scope` ve `start_url` değerleri uygulama klasörüne görelidir. Aynı paket GitHub Pages proje yolunda ve Cloudflare kökünde çalışabilir. Service worker yalnız HTTPS veya yerel geliştirme bağlamında etkinleşir; kapsamı uygulama klasörüdür.

`npm run build`, açık eğitim dosyalarının içeriklerinden SHA-256 özetleri ve bir sürüm kimliği üretir. Oluşan `yds90/offline-manifest.js` dosyasını kaynak değişiklikleriyle birlikte commit et. CI, yeniden derlemenin bu dosyayı değiştirmediğini denetler. Manifest uygulamanın özgün HTML belgesini de içerir; önizleme hizmetinin sonradan eklediği HTML, çevrimdışı ders paketine alınmaz. Diğer uygulama dosyaları yayın alanında geçici olarak farklı sürümlerden gelirse yeni paket kabul edilmez. Çalışan sayfa mevcut sürümünü korur; kullanıcı güncellemeyi başlatmadan sayfa kendiliğinden yenilenmez.

Önbellek izin listesi dersleri, soru ve kelime metinlerini ve gerekli uygulama dosyalarını kapsar. Hesap uçları, kimlik doğrulama yanıtları, dışa aktarılan yedekler, sorgu parametreli dönüş adresleri, sesler ve eski kitap izin listesinde değildir. Yetkilendirme başlığı taşıyan istekler de önbelleğe alınmaz. Her kurulum kendi yoluna ait önbellekleri temizler. [Önbellek kuralları](../yds90/cache-policy.js) · [Service worker](../yds90/sw.js)

Bu paket özel hesaplar için çevrimdışı bir veritabanı oluşturmaz. Hesapla çalışırken bağlantı kesildiğinde kullanıcıya kaydın henüz tamamlanmadığı bildirilir. Cihazda çalışma tarayıcı kaydını kullanır. Tarayıcı verilerini temizlemek, özel gezinme penceresini kapatmak veya tarayıcının depolamayı boşaltması yerel kaydı ya da çevrimdışı paketi kaldırabilir; kişisel çalışma için düzenli JSON yedeği alınabilir.

Uygulama dosyaları açılmazsa başlangıç ekranındaki yeniden açma bağlantısı kullanılabilir. Bu sayfa yalnız kendi uygulama klasörünün service worker kaydını kaldırıp uygulamayı ağdan açar. Kişisel çalışma verilerini ve kimlik doğrulama kaydını silmez. Bağlantı gerektirir.

## Üretim e-postasını etkinleştir

Yayın doğrulamasında mevcut doğrulanmış üyeler giriş yapabildi. **Yeni kayıt ve parola kurtarma için özel SMTP, üretim Site URL ve izinli dönüş adresleri henüz tamamlanmadı.** Bu akışlarda e-postanın alıcıya teslim edildiği gösterilmedi.

1. Supabase Auth’ta e-posta ve parola ile girişi ve e-posta doğrulamasını etkin tut. Denetlediğin gönderici adresini ve özel SMTP sağlayıcısını proje ayarlarında yapılandır. SMTP parolasını yalnızca hizmetin gizli ayarlarında sakla.
2. GitHub Pages ana yayınsa **Site URL** alanına `https://onourimpram.github.io/yds-son-5-gun/yds90/` gir. **Redirect URLs** listesine tam dönüş adresi `https://onourimpram.github.io/yds-son-5-gun/yds90/index.html` ekle. İstemci hem kayıt hem kurtarma için kendi konumundaki `index.html` adresini gönderir. Cloudflare alan adıyla da hesap açılacaksa o gerçek alan adının `/yds90/index.html` adresini izin listesine ayrıca ekle.
3. Erişebildiğin bir posta kutusunda yeni üyelik aç. Doğrulama bağlantısını isteği başlattığın tarayıcıda aç. Giriş yap, bir çalışma kaydet ve sayfayı yeniden yükleyerek kaydı kontrol et. Ardından parola yenileme bağlantısı iste, yeni parolayı belirle ve yeni parolayla tekrar giriş yap.
4. Hesap sahibinin özel başlangıç profilini sunucuda doğrulanmış oturuma bağlamak için ilgili kişi kendi adresiyle ilk doğrulanmış girişini tamamlar. Bu adım yayın kaydında hâlâ bekleniyor. Yönetici rolü ve kişisel kayıtlar sunucuda tutulur.

Özel yöneticinin bilgileri, gerçek kullanıcı profilleri, SMTP kimlik bilgileri ve yönetim anahtarları genel depoya veya tarayıcı paketine yazılmaz. [Hesap doğrulama uygulaması](../yds90/auth.js) · [Yapılan testler ve açık doğrulamalar](dogrulama.md)

Son güvenlik danışmanı kontrolünde veritabanı erişim kurallarına ilişkin uyarı bulunmadı. Sağlayıcının sızdırılmış parola denetimi kapalıdır; Supabase bu özelliği Pro ve üzeri planlarda sunar. Bu özellik etkinmiş gibi bir güvence verilmez ve yayın işlemi bir ücretli plan yükseltmesi yapmaz. [Supabase parola güvenliği belgesi](https://supabase.com/docs/guides/auth/password-security)
