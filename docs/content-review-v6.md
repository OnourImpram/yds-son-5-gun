# YDS 90 · 6. sürüm içerik incelemesi

Uygulamada **717 ayrı soru** bulunuyor. Günlük çalışma havuzunda 377, başlangıç taramasında 20, A–D denemelerinde toplam 320 soru var. Her deneme 80 sorudan oluşuyor. Ders içi örnekler ve sözcük kartları bu sayıya dahil edilmedi.

## Eklenen sorular

6. sürüm günlük havuza R001–R240 arasındaki 240 soruyu, denemelere C01–C80 ile D01–D80 arasındaki 160 soruyu ekledi. Tablodaki “Günlük toplam” sütunu yeni günlük soruları da içerir.

| Soru türü | Yeni günlük | Günlük toplam | C | D |
| --- | ---: | ---: | ---: | ---: |
| Kelime | 22 | 70 | 6 | 6 |
| Dil bilgisi | 22 | 69 | 10 | 10 |
| Cloze test | 25 | 27 | 10 | 10 |
| Cümle tamamlama | 22 | 25 | 10 | 10 |
| Çeviri | 26 | 36 | 6 | 6 |
| Okuma | 48 | 58 | 20 | 20 |
| Diyalog | 16 | 18 | 5 | 5 |
| Yakın anlam | 24 | 34 | 4 | 4 |
| Paragraf tamamlama | 18 | 20 | 4 | 4 |
| Anlam bütünlüğünü bozan cümle | 17 | 20 | 5 | 5 |
| **Toplam** | **240** | **377** | **80** | **80** |

Yeni 31 ortak metnin 22'si okuma, 9'u cloze test içindir. Her okuma metninde dört soru, her cloze metninde beş boşluk bulunur. Yeni çevirilerin 19'u İngilizceden Türkçeye, 19'u Türkçeden İngilizceyedir. [On dersin](../yds90/content/lessons.json) her birinde çözümlü örneğin ardından aynı beceriyi farklı bir bağlamda sınayan ikinci bir alıştırma, yanıt ve açıklama bulunur.

## İçerik denetiminden örnekler

- **C28 · Gerekli koşul.** Kâğıt 1865'te üretilmiş olabilir. Bu bilgi metnin 1870'ten sonra yazılıp yazılmadığını belirlemez. Kâğıdın üretim tarihini doğrudan yazarlık kanıtı sayan yorum elenir.
- **D17 · Edilgen ortaç.** “Any marked seeds” öbeğinin ardından gelen “found in their gardens”, “that were found in their gardens” yapısının kısa biçimidir. Nesnenin açıkça yazılması, “finding” sözcüğünün tekil isim olarak da okunabildiği eski belirsizliği giderir.
- **D44 · Zaman sınırı.** 12 Mayıs saat 07.00'deki yağış, ölçümü 06.00'da yapan pansiyonun 13 Mayıs kaydına, ölçümü 08.00'de yapan komşu istasyonun 12 Mayıs kaydına girer. Kararı belirleyen, iki yerde de ölçüm tarihinin kayda geçirilmesidir.
- **R098 · Çeviri ve çıkarım.** “Were more likely” iki grubun kursu tamamlama olasılıklarını karşılaştırır. Gruplardaki kişi sayıları veya tanıtım oturumunun nedensel etkisi verilmez.
- **R190 ve R198 · Kapsam.** İlk soruda iki mektup için tanınan istisna kitaptaki yazışmalarla sınırlıdır. İkincisinde “do not necessarily imply”, hızlı okuyan öğrencilerin daha fazla anladığı sonucunu zorunlu kılmaz. Böyle bir ilişkinin olamayacağını da göstermez.

## Doğrulama kaydı

[İlk soru dosyasından](../kaynak/assessment.json) 180, [ek soru dosyasından](../yds90/content/questions.json) 505 ve [sözcük ayrımlarından](../kaynak/enrichment_v2.json) 32 soru yüklendi. [Öğrenme motorunun](../yds90/engine.js) oluşturduğu havuzda 717 benzersiz soru kimliği doğrulandı. Ek soru dosyasındaki önceki 105 soru ve dokuz ortak metin başlangıç sürümüyle karşılaştırıldı ve aynı kaldı.

- Yeni 400 sorunun her biri beş farklı seçenek, tek bir işaretli yanıt, bir ipucu, bir çözüm gerekçesi ve seçenek başına bir açıklama içerir. Metin olarak 400 farklı ipucu, 400 farklı gerekçe ve 2.000 farklı seçenek açıklaması sayıldı.
- Yeni cloze metinlerindeki 45 numaralı boşluğun her biri ilgili soruyla bir kez eşleşti. Anahtardaki yanıtlar yerlerine konduğunda açıkta boşluk kalmadı.
- Doğru yanıt A–E konumlarının her birinde C ve D için ayrı ayrı 16, yeni günlük sorular için 48 kez yer alıyor. Romen rakamı seçilen 27 soru dışarıda bırakıldığında 373 sorunun 62'sinde doğru seçenek diğer dördünden daha uzun. Eşit uzunluktaki seçenekler bu sayıya katılmadı.
- Birleştirilen `73089d5` sürümünde [soru havuzu kontrollerini](../yds90/tests/engine.test.mjs) de içeren 34 Node testi geçti. Bu kontroller veri yapısını ve uygulamanın sınanan davranışlarını doğrular. Bir çeldiricinin bütün okuyucular tarafından nasıl yorumlanacağını belirleyemez.

Çalışma ortamı kesintisinden sonra ders dosyasının SHA-256 özeti önceki kayıtla eşleşti. Yeni sorular çalışma kayıtlarından yeniden derlendi. Günlük dil bilgisi ve cloze sorularının bazı açıklamaları ile R198–R205 arasındaki bazı çeldiriciler ve açıklamalar yeniden yazıldı. Yukarıdaki kontroller birleştirilen sürüme aittir. Soru dosyasının kesinti öncesi sürümle bayt düzeyinde aynı olduğu ileri sürülmüyor.

## Sonuçları yorumlarken

Bunlar öğretim amacıyla yazılmış özgün alıştırmalardır. Metinlerdeki kurmaca araştırma senaryoları gerçek araştırma bulgusu olarak kullanılmamalıdır. Soruların güçlüğü ve ayırt ediciliği aday yanıtlarıyla kalibre edilmedi. Deneme formları arasında psikometrik eşitleme yapılmadı. İki deneme arasındaki puan farkı tek başına öğrenme miktarını veya resmî sınav sonucunu göstermez.

Günlük havuz sonludur. [90 günlük program](ogrenme-programi.md) yanlışlara ve zamanı gelen tekrarlara yeniden yer verir. Daha önce görülen sorulardaki başarıyı ilk karşılaşmadaki başarıdan ayrı yorumlamak gerekir.
