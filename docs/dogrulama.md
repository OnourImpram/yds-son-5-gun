# YDS 90 · 6.0.0 doğrulama kaydı

Bu kayıt eğitim içeriğinin, öğrenme motorunun, arayüz denetleyicisinin ve kişisel kayıt kurallarının sınanan davranışlarını açıklar. Testlerde sentetik kullanıcılar ve yanıtlar kullanıldı. Gerçek hesap sahibinin özel bilgileri genel depoya alınmadı.

## Otomatik doğrulama

**48 testin 48'i geçti; başarısız veya atlanan test yok.** Ana dala alınan sürümün [GitHub Actions çalışması](https://github.com/OnourImpram/yds-son-5-gun/actions/runs/49057415782) testleri, derlemeyi, yayın paketini ve commit edilmiş çevrimdışı manifesti birlikte doğruladı. Depo kökünde `npm run verify` komutu aynı denetimleri yeniden çalıştırır.

| Test alanı | Sayı | Sınanan davranış |
| --- | ---: | --- |
| Motor ve içerik | 27 | Soru bütünlüğü, uyarlama, takvim, geçmiş, tekrar aralıkları, dört tam deneme ve 90 günlük plan |
| Oturum kuralları | 7 | Sayaçlar, kaldığı yerden devam, seçilmiş yanıtın teslimi, boşlar ve yedek doğrulama |
| Arayüz denetleyicisi | 7 | Ekran üretimi, çözümün görülmesi, çakışan kayıtlar, hesap değişimi ve atomik geri yükleme |
| Hesap API'si ve çevrimdışı paket | 7 | Oturum sınırı, kaybolan kayıt onayı, önbellek izinleri ve paket bütünlüğü |
| **Toplam** | **48** | |

[Motor testleri](../yds90/tests/engine.test.mjs), [öğrenme testleri](../yds90/tests/learning.test.mjs), [oturum testleri](../yds90/tests/study-session.test.mjs) ve [arayüz testleri](../yds90/tests/app.test.mjs) gerçek 717 soruluk bankayı kullanır. Arayüz testleri 68 ekran durumunu, on dersi, dört denemeyi ve 326 sentetik yanıtı kapsar. Bu testlerde DOM ve hesap aktarımı taklit edilir. Bunlar gerçek tarayıcıda yapılan kullanıcı akışı testlerinden ayrı değerlendirilir.

### Öğrenme ve kayıt ayrımları

- İlk, tekrar, yardımlı, boş ve hiç açılmamış yanıtlar ayrılır. Önceki sınav dökümü çalışma önceliğini etkileyebilir; yeni çözülmüş sorulara veya doğru sayısına eklenmez.
- Bir sorunun ipucunu alıp boş bırakmak veya sonradan çözümünü açmak, yeni denemede bağımsız ilk başarı oluşturmaz.
- Haftalık özet, önceki haftalarda verilmiş ilk yanıtları da dikkate alır. Aynı soruya bu hafta dönmek onu yeni soru yapmaz.
- Bir tekrarın vadesinden önce doğru çözülmesi sonraki tekrar tarihini ileri taşımaz. Boş yanıt tek başına belirli bir dil becerisindeki hata kanıtı olarak kullanılmaz.
- İstanbul gece yarısı, artık gün ve 90 günlük programın iki sınırı test edilir. Önceden görev, not veya günlük kart çalışması bulunan planların tarihleri korunur.
- Geçerli eski yanıtlar korunur. Bozuk geçmiş satırları, kişisel yedekte ham biçimde saklanarak çalışma istatistiğinden ayrılır.

### 90 günlük örnek koşular

Aşağıdaki koşularda bütün yanıtlar doğru verildi. Yalnızca planın ürettiği çalışma setleri yürütüldü. Her planda 176 farklı kart atandı.

| Günlük süre | Toplam rutin yanıt | Farklı rutin soru | Yeni soru içeren gün | Vadesinden erken tekrar |
| --- | ---: | ---: | ---: | ---: |
| 10 dakika | 134 | 74 | 74 | 0 |
| 45 dakika | 860 | 377 | 86 | 0 |
| 240 dakika | 2.078 | 377 | 86 | 0 |

Bu sayılar seçim kurallarına ilişkin teknik örneklerdir. Bir kişinin gerçekleştireceği çalışma miktarını, öğrenme kazanımını veya resmî sınav puanını tahmin etmez. Daha fazla serbest oturum açılması yeni soru havuzunu daha erken tüketebilir. [Programın kuralları](ogrenme-programi.md) · [İçerik incelemesi](content-review-v6.md)

## Canlı Chromium doğrulaması

[Yayımlanmış uygulamaya karşı çalışan test](https://github.com/OnourImpram/yds-son-5-gun/actions/runs/49058331020/job/150903728510) **9 senaryonun 9'unu geçti**. Tarayıcıda açılan paketin sürümü, depodaki `d2a9c1b16f39ec7da961f307` kimliğiyle eşleşti. JavaScript sayfa hatası veya beklenmeyen yerel iletişim kutusu görülmedi. [Makine tarafından okunabilir kayıt](browser-verification-v6.json)

| Senaryo | Canlı sitede gözlenen sonuç |
| --- | --- |
| İlk açılış | 1.440 piksel masaüstünde 717 soru, dört deneme ve 176 kart gösterildi. |
| Tarama ve devam | On dakikalık ayarda dört soru açıldı. Duraklatma ve yenileme sonrasında kontrol edilmiş cevap ile henüz kontrol edilmemiş seçim korundu. Bitirildiğinde iki cevap kaydedildi, iki soru atlanmış kaldı. |
| JSON yedek | Dosya indirildi. Geçersiz sürüm reddedildi. Geçerli dosya onaydan önce uygulanmadı; geri yüklenen hedef ve iki yanıt yenilemeden sonra korundu. |
| D formu | D01–D80 sırası, 180 dakikalık son süre ve ipucunun bulunmaması doğrulandı. Seksen boş toplam paydaya girdi; tek başına beceri hatası oluşturmadı. Açılmamış bir sorunun çözümü incelendiğinde görülme kaydı değişti. |
| Ders ve kelime | On ders, yeni bağlama aktarma örneği, ders notu, kelime değerlendirmesi ve on becerinin raporu çalıştı. |
| Mobil görünüm | 390 piksel genişlikte başlangıç, soru, geri bildirim, sonuç, plan ve günlük özet ekranlarında yatay taşma görülmedi. Dokunma ile yanıt seçildi. Masaüstü ve mobil ekran görüntüleri ayrıca incelendi. |
| Çevrimdışı paket | 21 genel dosya, doğru sürüm kimliği ve uygulama kapsamıyla doğrulandı. |
| Bağlantısız yenileme | Ağ kapalıyken hem `/yds90/` hem `/yds90/index.html` hizmet çalışanından açıldı. İki cevap ile 80 boş teslimden oluşan 82 geçmiş kaydı, ders tamamlama kaydı ve kelime tekrarı korundu. |
| Otomatik teslim | Ayrı tarayıcı bağlamında saat ilerletildi. Deneme 179. dakikada açıktı; 180 dakika geçince bir seçim ve 79 boşla kendiliğinden tamamlandı. |

Süre testi üç saat gerçek zaman bekleyerek yapılmadı. Mobil kontrol fiziksel telefonda değil, Chromium'un dokunmatik mobil görünümünde yapıldı. Canlı testlerin tamamı geçici misafir bağlamlarındaydı; gerçek hesaplara giriş yapılmadı. E-posta teslimi ve özel bulut kaydına ilişkin açık adımlar aşağıda ayrıca belirtilmiştir.

## Kişisel kayıt ve hesap sınırları

Hesap API'si testleri, yanıtı kaybolmuş bir kaydı yalnızca aynı hesapta, aynı içerikle ve tam sonraki revizyonda bulunduğunda başarılı kabul eder. Başka bir güncelleme aynı kabulü alamaz. Arayüz testleri gecikmiş isteklerin yeni hesaba taşınmadığını, ardışık kayıtların revizyon sırasını koruduğunu ve hesabın özel verisinin misafir kaydına yazılmadığını denetler.

Yedek geri yüklemede açık profil ve ilerleme, sunucu iki kaydı birlikte kabul etmeden değiştirilmez. Çakışma veya hata halinde önceki belge ekranda kalır. Daha önce başlatılmış dosya okuması, sonradan seçilen dosyayı veya başka hesabı değiştiremez. Diğer sekmede çıkış yapıldığında özel ekran içeriği temizlenir.

Ayrılmış canlı Supabase projesinde [SQL izolasyon testleri](../backend/tests/rls.sql) sentetik kullanıcılarla yeniden çalıştırıldı ve işlemler geri alındı. Bir öğrenci başka öğrencinin kaydını okuyamadı; yetkili yönetici özel çalışma kaydını açabildi. Doğrulanmamış hesap, geri alınmış yönetici yetkisi, eski revizyon ve iki kaydın birlikte içe aktarılması kontrolleri geçti. Bu sürüm veritabanı şemasını değiştirmedi.

## Yayın ve çevrimdışı paket

Yayın denetimi **1.753 dağıtılabilir dosyayı** kontrol etti. Sunucu SQL dosyaları ve özel başlangıç kayıtları web paketine girmedi. Envanter kontrolü 717 soru, 377 rutin soru, 20 tarama sorusu, dört tam form, 176 kart ve on dersin aktarım örneğini doğruladı.

Çevrimdışı paket, yalnız izin listesindeki genel eğitim dosyalarını kabul eder. Her dosyanın SHA-256 özeti ve bütün paketin sürümü denetlenir. Eksik veya farklı sürümlerden oluşan paket kabul edilmez. Yetkilendirme başlıklı istekler, hesap yanıtları, sorgu parametreli dönüş adresleri ve kişisel yedekler önbelleğe alınmaz. Uygulama yolu dışındaki önbellekler silinmez.

Sesler, kart görselleri ve eski kitap çevrimdışı ders paketine dahil değildir. Hesapla çalışan kullanıcının internet kesintisindeki değişiklikleri için kalıcı çevrimdışı hesap veritabanı yoktur. Arayüz kaydedilmemiş değişikliği bildirir. Cihazda çalışma ise tarayıcı kaydını kullanır. [Yayınlama ve kurtarma adımları](yayinlama.md)

## Açık üretim hesabı adımları

Önceki 5. sürümde doğrulanmış test öğrencisi ve yöneticiyle tarayıcıdan giriş, buluta kayıt, yeniden yükleme ve yetki ayrımı gözlendi. Bu gözlem yeni kayıt e-postasının teslimini sınamaz.

- Özel SMTP, üretim Site URL ve izinli Auth dönüş adresleri tamamlanmayı bekliyor. Yeni üyelik doğrulama ve parola kurtarma e-postasının alıcıya teslimi uçtan uca doğrulanmadı.
- Hesap sahibinin özel başlangıç kaydının gerçek doğrulanmış hesabına ilk girişte bağlanması bekleniyor. Rol bağlama kuralı sentetik hesaplarla sınandı.
- Soru güçlükleri aday yanıtlarıyla kalibre edilmedi; tam denemeler arasında psikometrik eşitleme yapılmadı. Başarı yüzdesi resmî YDS puanı veya 90 puana ulaşma olasılığı olarak sunulmaz.
