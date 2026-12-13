# YDS 90 · 7.0.0 doğrulama kaydı

13 Aralık 2026. Bu sürüm kelime ve derslerde yanıt üretmeyi, zamanlı geri dönüşleri, güven düzeyine göre incelemeyi ve kişinin kendi hata açıklamasını çalışma akışına ekler. Testlerde yalnız sentetik kullanıcılar ve yanıtlar kullanılır. Özel kullanıcı kayıtları genel depoya alınmaz.

## Otomatik doğrulama

**66 testin 66’sı geçti; başarısız veya atlanan test yok.** Depo kökünde `npm run verify` testleri, derlemeyi ve yayın paketinin bütünlüğünü birlikte doğrular.

| Alan | Test | Kapsam |
| --- | ---: | --- |
| Motor ve eğitim içeriği | 27 | 717 soru, dört tam form, geçmiş, uyarlama, 90 günlük takvim, aralıklı tekrar |
| Öğrenme psikolojisi kuralları | 11 | Güvenin paydası, 30 görev, öz değerlendirme, açılmış yanıtlar, başlama planı ve bozuk verinin kurtarılması |
| Oturum kuralları | 7 | Sayaç, bekleyen seçim, boş teslim, kaldığı yerden devam, eski yedekler |
| Arayüz denetleyicisi | 14 | Ekranlar, kart ve ders akışları, hata notları, güven filtreleri, hesap ayrımı ve atomik geri yükleme |
| Hesap API’si ve çevrimdışı paket | 7 | Oturum sınırı, kaybolan kayıt onayı, önbellek kapsamı ve dosya özetleri |
| **Toplam** | **66** | |

[Öğrenme psikolojisi testleri](../yds90/tests/psychology.test.mjs) on dersin üçer görevinde tam döngüyü yürütür. [Arayüz testleri](../yds90/tests/app.test.mjs) gerçek eğitim içeriğini kullanır; DOM, tarayıcı API’leri ve hesap aktarımı bu testlerde taklit edilir. Gerçek Chromium senaryoları ayrı çalışır.

### Yeni kayıt kurallarının sınırları

- Cevabı üretmeden açılan bir kelimeye olumlu derece verilemez. Klavye, filtre, yön değişimi veya yeniden yükleme bu ayrımı silemez. Elle seçilmiş, sıranın başında olmayan bir kart da yeniden açılır.
- Dersin okunması, yanıtın açılması ve öz değerlendirme ayrı kaydedilir. Açılmış fakat değerlendirilmemiş yanıt yeniden yüklemeden sonra sürer. Yanıt taslağı saklanmaz.
- Zamanı gelmeden yinelenen bir işlem ders aralığını ilerletmez. Aynı örneğe dönmek yeni örnek başarısı oluşturmaz. Geri bildirimden sonra değiştirilmek istenen hatırlama yöntemi kabul edilmez.
- Güven tablosu tüm geçmiş üzerinden ilk karşılaşmayı belirler; tekrarları, yardımlı cevapları, boşları, gelecekteki kayıtları ve önceden açılmış çözümleri dışarıda tutar. Güven kategorileri olasılığa dönüştürülmez.
- Hata adımları yalnız öğrencinin seçtiği nedene göre açılır. Kısa not, belirli soru ve teslim kaydına bağlanır; eski yedekte iki sorunun teslim kimliği aynı olsa bile yanlış kayıt değişmez.
- Bozuk isteğe bağlı alanlar ham değerleriyle özel yedekte korunur. Geçerli eski yanıtlar, ders notları ve plan tarihleri silinmez. Bulut yedeği normalleştirildikten sonra da mevcut boyut sınırını sağlamalıdır.
- Tam deneme sürerken ders çözümleri açılmaz. Hesap değişiminde eski kişisel taslaklar ve bekleyen yazma işlemleri yeni hesaba taşınmaz.

## Gerçek tarayıcı doğrulaması

[Yayın öncesi iş akışı](../.github/workflows/verify.yml) pull request’in derlenmiş paketini geçici yerel sunucuda gerçek Chromium ile sınar. [Canlı iş akışı](../.github/workflows/browser-verify.yml) ana dala alınan paketin GitHub Pages’te görünmesini bekler ve aynı senaryoları yayın URL’sinde çalıştırır.

**Yayın öncesinde 14/14, canlı sitede 14/14 senaryo geçti; iki koşuda da tarayıcı hata sayısı 0.** Masaüstü ve 390 piksel mobil görüntüler gözden geçirildi. Mobil akışlarda yatay taşma 0 piksel; hatırlama denetiminin dokunma alanı 44 piksel olarak ölçüldü.

| Kayıt | Sonuç | Bağlantı |
| --- | --- | --- |
| Ana dal otomatik doğrulaması | 66/66; 0 başarısız, 0 atlanan test | [49102147522](https://github.com/OnourImpram/yds-son-5-gun/actions/runs/49102147522) |
| Birleştirme öncesi Chromium | 14/14; 0 tarayıcı hatası | [49101785804](https://github.com/OnourImpram/yds-son-5-gun/actions/runs/49101785804) |
| GitHub Pages yayını | Başarılı | [49102146544](https://github.com/OnourImpram/yds-son-5-gun/actions/runs/49102146544) |
| Canlı sitede Chromium | 14/14; 0 tarayıcı hatası | [49102147573](https://github.com/OnourImpram/yds-son-5-gun/actions/runs/49102147573) |

Yayın öncesi denetlenen commit `b9317a7fa41283f6111bb729c5ed28fc684cbbf6`, ana dala alınan commit `633f05dc847fff1b40db8bc9c4b4646fddac0f02`. Her iki ortamda doğrulanan genel paket kimliği `6fd7b8596be3e6360ec0d5f4`. Senaryo sonuçları ve kapsam sınırları [makine tarafından okunabilir kayıtta](browser-verification-v7.json) saklanır. Önceki sürümün doğrulamaları [6.0.0 arşivinde](dogrulama-v6.md) tutulur.

| Akış | Sınanan davranış |
| --- | --- |
| İlk masaüstü açılışı | Paket kimliği, içerik sayıları ve yatay taşma |
| Tarama ve devam | Seçim, teslim, duraklatma, yenileme ve yarım kalan cevap |
| JSON yedek | Gerçek dosya indirme, geçersiz sürümü reddetme, onay ve kalıcılık |
| D formu | 80 soru, mutlak 180 dakika, boşlar ve çözümün görülmesi |
| Ders ve kart | Ders notu, örnek çözümü, kart derecesi ve beceri raporu |
| Hatırlama ve başlama planı | Yazılı/sözlü/hatırlanamayan yanıtlar, açılmış kartın yeniden yüklenmesi |
| Zamanlı ders dönüşü | 10 dakikalık aynı örnek, 24 saat sonra farklı örnek ve kayıt ayrımı |
| Güven ve hata notu | Üç güven grubu, ilk cevaplar, açıklama, tekrarın hariç tutulması |
| Öğrenme yedeği ve çevrimdışı devam | Yeni alanlarla gerçek indirme, içe aktarma ve bağlantısız yenileme |
| 390 piksel mobil kullanım | Başlangıç, soru, geri bildirim, sonuç, plan ve Bugün |
| Mobil öğrenme akışı | Ders yanıtı, öz değerlendirme, güven tablosu ve kart geri bildirimi |
| Genel çevrimdışı paket | İzinli 22 dosya, sürüm kimliği ve doğru uygulama kapsamı |
| Bağlantısız iki giriş yolu | `/yds90/` ve `/yds90/index.html` üzerinden geçmişin korunması |
| Süresi dolan deneme | 179. dakikada açık oturum, 180 dakika sonrasında otomatik teslim |

Süreler tarayıcının test saati ilerletilerek sınanır; gerçek zamanlı üç saatlik bekleme yapılmaz. Mobil senaryolar fiziksel telefonda değil, Chromium’un dokunmatik mobil görünümünde çalışır. Tarayıcı akışlarında gerçek hesaplara giriş yapılmaz.

## Yayın paketi

Envanter kontrolü **1.754 dağıtılabilir dosyayı**, 717 çoktan seçmeli soruyu, dört tam formu, 176 kartı, on dersi ve 30 ayrı ders görevini doğruladı. Özel başlangıç kayıtları ve sunucu SQL’i web paketine alınmadı. Çevrimdışı paket 22 genel eğitim dosyasının SHA-256 özetlerini denetler. Hesap yanıtları, kişisel yedekler ve yetkilendirme başlıklı istekler önbelleğe girmez. Sesler, kelime görselleri ve eski kitap çevrimdışı paketin dışındadır.

## Açık kapsam ve hesap kurulumu

Bu sürüm Supabase şemasını veya hesap rollerini değiştirmez. Daha önce sentetik öğrenci/yönetici hesaplarıyla yapılan bulut kayıt ve erişim testleri [önceki doğrulama kaydında](dogrulama-v6.md) açıklanır; bu sürümde yeniden canlı hesap testi yapıldığı ileri sürülmez.

Özel SMTP, üretim Site URL ve izinli Auth dönüş adreslerinin tamamlanması; üyelik ve parola kurtarma e-postalarının alıcıya ulaşması; hesap sahibinin ilk doğrulanmış girişi açık üretim adımlarıdır. [Hesap kurulumu](yayinlama.md)

Yazılım testleri, kuralların tarif edildiği gibi çalışmasını denetler. Öz değerlendirmelerin doğruluğunu, kişiye en uygun tekrar aralığını veya YDS puanındaki artışı doğrulamaz. [Bilimsel tasarım ve kaynak sınırları](learning-psychology-v7.md)
