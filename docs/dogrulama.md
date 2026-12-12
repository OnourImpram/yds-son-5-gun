# YDS 90 sürüm doğrulaması

Bu kayıt, 5.0.0 sürümünde uygulama, öğrenme motoru ve özel hesap hizmeti için yapılan kontrolleri açıklar. E-posta teslimi ve gerçek hesap sahibinin ilk girişi ayrı doğrulama gerektirir.

## Otomatik testler

**13 testin 13’ü geçti.** On bir test öğrenme motoru ve içerik bütünlüğünü, iki test tarayıcıdaki hesap API’sinin istek ve hata davranışını kapsadı. Test takımı depo kökünde `npm test` ile yeniden çalıştırılır. [Öğrenme motoru testleri](../yds90/tests/engine.test.mjs) · [Hesap API’si testleri](../backend/tests/account-api.test.mjs)

- 317 sorunun kimlikleri, seçenekleri ve gerekçeleri kontrol edildi. İki tam formun 80’er sorusu, grup sıraları ve ortak pasajları korundu. Cloze maddelerinin işaretleri ve boşlukları eşleşti.
- İlk, tekrar, yardımlı, boş ve hiç görülmemiş yanıtların kaydı sınandı. Özel başlangıç dökümünün yeni yanıtlara eklenmeden çalışma önceliğini etkilediği denetlendi.
- Aralıklı tekrarın zaman sınırları, 90 günün görevleri, 176 kelimeye erişim, iki deneme günü, sınav öncesi ek tekrar aralığı ve ardışık karma pratik oturumları sınandı.

- Eski veya bozuk yanıt/tekrar satırlarının ekranı durdurmadan ayrılması, geçerli geçmişin korunması ve ham satırların kişisel yedekte çoğalmadan saklanması sınandı.

## Canlı veritabanı

Ayrılmış Supabase projesinde sentetik kullanıcılarla satır düzeyinde erişim ve RPC izinleri sınandı. Bir öğrenci başka bir öğrencinin kaydını okuyamadı. Yetkili yönetici üye kaydını inceleyebildi. Doğrulanmamış hesap ve geri alınan yetki kontrolleri geçti. Çakışan revizyon reddedildi. Profil ve ilerlemeyi birlikte değiştiren içe aktarmada ikinci revizyon çakıştığında iki kayıt da önceki durumunu korudu. Bu denetimde Supabase Security Advisor uyarı bildirmedi. [Veritabanı test senaryoları](../backend/tests/rls.sql)

## Chromium ile gözlenen akışlar

| Senaryo | Gözlenen sonuç |
| --- | --- |
| Misafir pratiği | İki uyarlamalı soru üzerinde ipucu, yanlış yanıt geri bildirimi, süre ve oturuma devam akışı çalıştı. |
| Öğrenci hesabı | Doğrulanmış öğrenciyle giriş yapıldı. Çalışma buluta kaydedildi ve sayfa yeniden yüklendiğinde geri geldi. Öğrenci yönetici ekranında üye kayıtlarını açamadı. |
| Yönetici hesabı | Yetkili hesap üye listesini açtı ve seçilen öğrencinin özel çalışma kaydını görüntüledi. |
| Dar ekran | 390 piksel genişliğindeki Chromium görünümünde mobil gezinme çalıştı. İncelenen ekranda yatay taşma görülmedi. Bu kontrol fiziksel telefon testi değildi. |
| Kelime kartı | Hatırlama, yanıtı açma ve ses denetimi kullanıldı. Bu kontrol seslerin dilbilimsel doğruluğunu ölçmez. |
| Tam deneme | Form B, 80 soru ve 180 dakikalık sayaçla açıldı. Pasajlar gösterildi ve deneme sırasında ipucu sunulmadı. Oturuma dönüldü ve boş yanıtların teslimdeki puanlaması kontrol edildi. Üç saatlik gerçek zamanlı bekleme yapılmadı. |
| Sekmeler arası çıkış | Bir sekmede hesaptan çıkılınca diğer sekmedeki özel ekran temizlendi. |

## Açık doğrulamalar ve yorum sınırı

- Üretim için özel SMTP, Site URL ve izinli dönüş adresleri tamamlanmayı bekliyor. Yeni üyenin kayıt e-postasını alıp doğrulaması ve parola kurtarma e-postasını alıp yeni parola belirlemesi uçtan uca gösterilmedi. Mevcut doğrulanmış hesapla başarılı giriş, e-posta teslimini sınamaz. [Üretim kurulum adımları](yayinlama.md)
- Özel başlangıç profilinin gerçek hesap sahibinin doğrulanmış hesabına ilk girişte bağlanması bekleniyor. Veritabanındaki rol bağlama kuralı sentetik hesaplarla sınandı.
- Rutin kullanım için 137 soru ayrılmıştır. Diğer 20 soru taramaya, 160 soru iki tam denemeye aittir. Rutin setler birkaç hafta içinde önceden görülen maddeler içerebilir. Testler seçim kurallarını ve kayıt davranışını doğrular. Öğrenme etkisi, gerçek YDS başarısı ve puan tahmin geçerliği için sonuç sunmaz. [Program ve ölçüm kuralları](ogrenme-programi.md)
