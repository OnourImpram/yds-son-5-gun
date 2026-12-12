# YDS çalışma programı ve puanların yorumu

Program 90 takvim günü sürer. Başlangıç tarihi ve günlük süre kişiye aittir. Gün 45 ve 80, her biri 80 soru ve 180 dakika içeren tam denemelere ayrılmıştır. Diğer 88 günde kart, ders, soru çözümü ve hata notu görevleri vardır. Bu günlerdeki görev sürelerinin toplamı profildeki günlük süreye eşittir. İki deneme için ayrı bir üç saatlik oturum gerekir.

| Günler | Çalışmanın odağı | Öğrencinin üreteceği çıktı |
| --- | --- | --- |
| 1–10 | Tanılama ve temel | Kararı belirleyen yapı, sözcük veya kanıtı gösterme |
| 11–28 | Yapı ve anlam | Bir seçeneği kiplik, kapsam veya bağlaç farkıyla eleme |
| 29–48 | Çıkarım ve aktarım | Bir metindeki kuralı yeni bağlamda kullanma ve Form A’yı çözme |
| 49–68 | Karışık ve süreli çalışma | İki yakın seçeneği karşılaştırma ve bir hata için düzeltme gerekçesi yazma |
| 69–84 | Deneme ve hata onarımı | Form B’yi çözme ve iki yanlışın kaynağını açıklama |
| 85–90 | Son pekiştirme | Önceden görülen bir hatayı açıklamayı açmadan yeniden çözme |

Her deneme günü dışındaki güne iki kart atanmıştır. Böylece 176 kartın tamamı bir kez gündeme gelir. Önceden çalışılan kartların vadesi ayrıca izlenir. Bir kelimenin görülmesi, bağımsız üretilebildiğinin kanıtı sayılmaz. Başlangıçtan 90 gün sonra hedef sınava hâlâ zaman varsa uygulama, aradaki günler için vadesi gelen kartları ve hata defterini kullanan kısa bir tekrar önerir. Hedef sınavın tarihini güncel takvimden denetleyin. [ÖSYM sınav takvimi](https://osym.gov.tr/Sayfa/SinavTakvimi)

## Ölçüm ve seçim kuralları

- Genel ilk yanıt doğruluğunun paydası, önceden yanıtlanmamış maddelerdeki yardımsız ilk denemelerdir. Yanlışlar ve denemede teslim edilen boş sorular paydada kalır. İlk denemede ipucu kullanılmışsa bu soru daha sonraki bir doğru yanıtta da ilk bağımsız doğruya dönüşmez.
- Bir beceride henüz ölçüm yoksa doğruluk boş gösterilir. Kişinin hesabına eklediği bir eski sınav dökümü yalnızca çalışma önceliğine sınırlı katkı yapabilir. Eski sınavdaki cevaplar yeni platform denemelerine eklenmez.
- Seçim kuralı, becerinin gözlenen hata oranını iki başlangıç gözlemiyle yumuşatır. Eski dökümün tür başına ağırlığı gözlem sayısının dörtte biri ve en fazla üç eşdeğer gözlemdir. Az gözlem, son sekiz gündeki hatalar ve hedefe kalan fark önceliği yükseltir. Bu değer yalnızca çalışma sırasını belirler.
- Karma pratik, vadesi gelen sorularla görülmemiş sorulara yer açar ve tek beceride yığılmayı azaltır. Tanı seti ile iki deneme formu rutin havuzun dışında tutulur. Seçilen ortak pasaj maddeleri birlikte ve özgün sırada açılır.
- Kart veya soru yanlışsa yeniden çalışma 10 dakika sonra gelir. İpucu alınan başarı en çok 30 dakika, zor hatırlanan başarı bir gün aralık üretir. Bağımsız başarılar 1, 3, 7, 14, 30, 60 ve 90 günlük basamaklarda ilerler. Kolay olarak değerlendirilen bağımsız yanıtta basamak aralığı 1,25 ile çarpılır. Vadesi gelmeden tekrarlamak daha uzun basamağa geçirmez. Bu süreler tasarım kararlarıdır.
- Tam formun ham yüzlük karşılığı, doğru sayısının 80’e bölünüp 100’le çarpılmasıyla elde edilir. İki form özgün öğretim içeriğidir. Madde güçlükleri deneysel olarak kalibre edilmemiştir. Platformdaki yüzdelerden bir resmî YDS sonucu veya başarı olasılığı hesaplanmaz.

## İçerik ve modül sözleşmesi

- Önceki kitabın [180 sorusu](../kaynak/assessment.json), [176 kelime kartı](../kaynak/vocabulary.json), [32 ek ayrım sorusu ve sözcük alıştırmaları](../kaynak/enrichment_v2.json) ve [çözümlü örnek–transfer çiftleri](../kaynak/study.json) özgün kaynak dosyalarında durur.
- Yeni içerikte [105 özgün soru](../yds90/content/questions.json) ve [10 Türkçe çözüm dersi](../yds90/content/lessons.json) bulunur. 105 sorunun 80’i sabit Form B’dir. 25’i bağımsız çalışmaya ayrılmıştır. Birlikte yüklenen kaynaklar 317 çoktan seçmeli madde içerir. Örnek senaryolar kurgusaldır.
- [Öğrenme motoru](../yds90/engine.js) depolama işlemi yapmaz. `createProgress` ilk durumu, `buildBank` normalleştirilmiş bankayı oluşturur. `selectPractice`, `dayPlan`, `bridgePlan`, `buildSimulation`, `dueReviews` ve `summarize` durumu okur. `recordAttempt`, `recordReview` ve `completeTask` yeni bir durum döndürür. Çağıran uygulama bu yeni durumu kullanıcının hesabında veya cihazında saklar.
- `recordAttempt` için `choice` sıfır tabanlı şık dizinidir. `null` boş yanıtı gösterir. `hinted`, `confidence` (0–3), `elapsedMs`, `errorCode`, `attemptId`, `viewed`, `mode` ve `at` isteğe bağlıdır. Aynı `attemptId` tekrar gönderilirse deneme ikinci kez yazılmaz. `recordReview` dereceleri 0 yanlış, 1 zor/yardımlı, 2 bağımsız ve 3 kolay bağımsızdır. İpucu kullanılan dereceler 1 ile sınırlanır.
- Soru nesnesi, `id`, `type`, `skill`, `stem`, `options`, `answer`, seçenek sırasıyla eşleşen `explanations`, `rationale`, `source`, `form`, `passage` ve `groupId` taşır. `buildSimulation` form maddelerine önceki teması gösteren `seen` alanını ekler. Yeni bir form üretmek amacıyla pasajlar veya sorular karıştırılmaz.

Doğrulamak için `node --test yds90/tests/engine.test.mjs` komutunu çalıştırın.

## İçerik denetimi

Yeni 105 maddenin doğru seçeneği kökü ve varsa ortak pasajı ile karşılaştırıldı. B41’in İngilizce karşılığından Türkçe kaynakta belirtilmeyen fail çıkarıldı. P11 ve P12’de ödünç alan kişi sayısı ile kullanım dönemi sayısı ayrıldı. P23’te geçmişe ilişkin güçlü çıkarım her iki ifadede de korundu. B33’te bir negatifin bulunmasıyla üzerindeki izin gözlemlenmesi ayrıldı. B66’da ortalama puan ile birincilik oyu farklı çevirilere açıkça bağlandı. Okuma ve paragraf sorularındaki bazı çeldiriciler, metinde anılan ayrıntıyı yanlış zamana, kişiye, nedene veya kapsama bağlayan seçeneklerle değiştirildi.

Dört cloze pasajı doğru seçenekler yerleştirilerek baştan sona okundu. Otomatik test her boşluğun bir kez geçtiğini, beş maddelik grubun sırasına uyduğunu ve tüm boşlukların doldurulduğunu kontrol eder. Ayrı bir test, rutin havuz boşsa tanı veya deneme formundan madde alınmasını engeller. Her gün 10 sorunun doğru yanıtlandığı sabit tohumlu örnek koşuda ilk 15 gün içinde 94 farklı pratik maddesi görüldü. Bu sonuç seçim kuralını sınayan bir örnektir; kişinin öğreneceği madde sayısı için tahmin üretmez.
