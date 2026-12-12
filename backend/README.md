# YDS 90 hesap verileri

Yeni bir Supabase veritabanında önce `yds_accounts_v1.sql`, ardından `yds_save_pair_v1.sql` uygulanır. İkinci dosya, profil ile ilerlemeyi birlikte değiştiren ayar ve yedek işlemlerini tek transaction içinde kaydeder.

## İlk yönetici ve özel başlangıç profili

Veritabanı operatörü, sahipliği bağımsız olarak doğruladığı e-posta adresini ve kullanıcıdan alınan başlangıç profilini `yds_private.pending_owners` tablosuna güvenilir bir yönetim bağlantısı üzerinden ekler. Adres küçük harfe dönüştürülür ve baştaki/sondaki boşluklar temizlenir. Yeni kayıtta `claimed_by` ve `claimed_at` boş kalır. Adres ve profil yalnızca özel veritabanında tutulur. Tarayıcıya gönderilen yapılandırmada projenin URL'si ve yayımlanabilir API anahtarı bulunur.

Supabase Auth'ta e-posta doğrulaması etkin olmalıdır. Adresini doğrulayan kişi ilk geçerli oturumunu açtığında sunucu eşleşen satırı kilitler. Yönetici rolü, kişisel profil ve başlangıç kaydındaki hesap kimliği ile bağlanma zamanı aynı transaction içinde yazılır. Sonraki girişler, kullanıcının güncel profilini korur. Hesap sonradan kapansa bile özel başlangıç kaydı eski hesap kimliğini tutar. Aynı adresle açılan yeni hesabın yönetici olabilmesi için operatörün ayrı bir yetkilendirme kararı gerekir.

Başlangıç kaydını yalnızca yetkili veritabanı operatörü inceleyebilir. Uygulama yöneticisi, kendi panelinde üyelerin hesap profillerini ve çalışma ilerlemelerini görür. Hesabın silinmesi bu özel kaydı kendiliğinden temizlemez.

## Doğrulama

`tests/rls.sql` sentetik kullanıcılar ve oturumlarla çalışır. Yetkileri, sahiplik bağının tek seferlik kurulmasını, oturumun kullanıcıyla eşleşmesini ve eşzamanlı yazıların revizyon kontrollerini sınar. Test işlemi sonunda geri alınır. Tarayıcı API'sinin istek biçimleri ve hata eşlemeleri için depo kökünde `node --test backend/tests/*.test.mjs` çalıştırılır.
