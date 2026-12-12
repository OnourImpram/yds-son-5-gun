# YDS 90

İngilizce YDS için kişisel bir çalışma alanı. Başlangıç tarihini, günlük çalışma süreni ve hedef puanını seçebilirsin. 90 günlük program, verdiğin yanıtlara göre soru seçer ve tekrar zamanı gelen sözcükleri yeniden karşına çıkarır. [Çalışma alanını aç](https://onourimpram.github.io/yds-son-5-gun/yds90/)

## İlk çalışma

1. **Bugün** ekranından kısa bir soru seti başlat veya **Soru atölyesi → Düzey taraması** ile başlangıç ölçümünü al.
2. **Çalışma planı** üzerinden günün kartlarını, dersini ve soru pratiğini aç. Gerekirse önceki bir güne dön. **Profil ve ayarlar** bölümünde çalışma süreni değiştirebilirsin.
3. **İlerlemem** bölümünde ilk bağımsız yanıtlarını, tekrarlarını ve hata defterini incele. Yanıt verirken ipucu kullanırsan kayıt yardımlı olarak işaretlenir.

| İçerik | Kapsam |
| --- | --- |
| Uyarlamalı pratik | 137 özgün çoktan seçmeli soru |
| Düzey taraması | 20 soru |
| Tam deneme | A ve B formlarında 80’er soru, her form için 180 dakika |
| Kelime çalışması | 176 görselli kart, iki yönde hatırlama, telaffuz ve örnek cümle sesleri |
| Çözüm dersleri | 10 soru türü için Türkçe yönergeler, çözümlü örnekler ve uygulama |

Bankadaki **317 soru** üç alana bölünür. 90 gün boyunca her gün yeni bir set çözmek istediğinde rutin havuz birkaç hafta içinde tekrarlar içerir. Önceden görülen maddeler ile yardımsız ilk yanıtlar ayrı izlenir. Soru güçlükleri psikometrik olarak kalibre edilmemiştir. Çalışma yüzdelerinden resmî sınav puanı veya hedefe ulaşma olasılığı hesaplanmaz. [Programın ve ölçümün ayrıntıları](docs/ogrenme-programi.md)

## Kayıt seçenekleri

**Cihazda çalışma** ilerlemeyi kullandığın tarayıcıda tutar. **Hesapla çalışma** profilini ve ilerlemeni doğrulanmış hesabına kaydeder. Başka bir cihazda aynı hesapla oturum açarak devam edebilirsin. Yetkili yönetici, üyelerin profillerini ve çalışma kayıtlarını inceleyebilir. JSON yedeği **Profil ve ayarlar** bölümünden indirilir veya geri yüklenir.

Doğrulanmış üyeyle giriş, buluta kayıt ve yönetici erişimi sınandı. Yayın sırasında kayıt ve parola yenileme e-postaları için özel SMTP ile üretim dönüş adreslerinin yapılandırılması bekleniyordu. E-posta teslimi ve hesap sahibinin ilk doğrulanmış girişi henüz doğrulanmadı. [Yayınlama ve hesap kurulumu](docs/yayinlama.md) · [Doğrulama kapsamı](docs/dogrulama.md)

## Beş günlük çalışma kitabı

Önceki **YDS Son 5 Gün** kitabı ayrı bir çalışma alanı olarak korunur. Etkileşimli kitapta beş günlük dersler, ses kayıtları ve sınav provası bulunur. [Etkileşimli kitap](https://onourimpram.github.io/yds-son-5-gun/kitap.html) · [347 sayfalık PDF](kitap/YDS_Son_5_Gun_Hazirlik_Kitabi.pdf)

2026-YDS/2 sonrasında hazırlanan ek, yayımlanan sekiz sorunun sınadığı ayrımlar için sekiz özgün alıştırma içerir. [Etkileşimli ek](https://onourimpram.github.io/yds-son-5-gun/2026-yds-2.html) · [Ek PDF](kitap/YDS_2026_2_Calisma_Eki.pdf) · [Kaynak kaydı](belgeler/2026-YDS-2.md)

## Geliştirme

Node.js 22 veya üzeriyle depo kökünde çalıştır:

```sh
npm run verify
python3 -m http.server 8000 --directory dist
```

Ardından yerel sunucuda [çalışma alanını aç](http://localhost:8000/yds90/). Platform statik dosyalarla çalışır. Hesap akışları Supabase bağlantısını kullanır. [Kitabı kaynaklardan üretme](belgeler/Yeniden_Uretim.md) · [Atıflar ve lisanslar](belgeler/Lisanslar_ve_Atiflar.md)
