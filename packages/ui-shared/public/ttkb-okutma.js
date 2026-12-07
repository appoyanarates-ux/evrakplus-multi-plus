/* =========================================================================
 * DersMatrix Ultimate — MEB TTKB 9 Sayılı Kurul Kararı (Öğretmenlik Alanları,
 * Atama ve Ders Okutma Esasları — 19/12/2025 tarih ve 129 sayılı TTKK dahil)
 *
 * Her öğretmenin ana branşına bağlı olarak aylık karşılığı okutabileceği
 * diğer dersleri ve Sayfa 44-45 özel açıklamalarını içerir.
 * Karar her zaman kullanıcıya aittir: rehberlik & uyarı verir, engellemez.
 * ========================================================================= */
(function (root) {
  'use strict';
  const EP = (root.EP = root.EP || {});

  const TTKB_META = {
    title: 'MEB TTKB Öğretmenlik Alanları, Atama ve Ders Okutma Esasları',
    decision: '20/02/2014 tarihli ve 9 sayılı Kurul Kararı',
    lastUpdate: '19/12/2025 tarihli ve 129 sayılı Kurul Kararı (Aralık-Ek 2817 TD)'
  };

  function ttkbNorm(s) {
    return String(s || '')
      .replace(/[Ââ]/g, 'a')
      .replace(/[Îî]/g, 'i')
      .replace(/[Ûû]/g, 'u')
      .replace(/[’'‘`]/g, '')
      .toLocaleLowerCase('tr')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/[^a-zçğıöşü0-9]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function asciiFold(s) {
    return String(s || '')
      .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i')
      .replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u');
  }

  /* 9 Sayılı Karar Ek Çizelgesi — Tüm Aktif Öğretmenlik Alanları (Sıra 1–97) */
  const TTKB_AREAS = [
    { no: 1, area: 'Adalet', aliases: ['Adalet'], courses: ['Adalet Alanı Dersleri', 'Zabıt Kâtipliği', 'İnfaz ve Koruma', 'Temel Hukuk Bilgisi', 'Hukuk ve Adalet'] },
    { no: 2, area: 'Aile ve Tüketici Hizmetleri', aliases: ['Aile ve Tüketici Hizmetleri'], courses: ['Aile ve Tüketici Hizmetleri Alanı Dersleri', 'Tüketici Hizmetleri', 'Sosyal Destek Hizmetleri'] },
    { no: 3, area: 'Almanca', aliases: ['Almanca', 'İkinci Yabancı Dil'], courses: ['Almanca', 'Meslekî Yabancı Dil (Almanca)', 'İkinci Yabancı Dil'] },
    { no: 4, area: 'Arapça', aliases: ['Arapça'], courses: ['Arapça', 'Mesleki Arapça'] },
    { no: 5, area: 'Ayakkabı ve Saraciye Teknolojisi', aliases: ['Ayakkabı ve Saraciye Teknolojisi'], courses: ['Ayakkabı ve Saraciye Teknolojisi Alanı Dersleri'] },
    { no: 7, area: 'Beden Eğitimi', aliases: ['Beden Eğitimi', 'Beden Eğitimi ve Spor'], courses: ['Beden Eğitimi ve Spor', 'Sağlık Bilgisi ve Trafik Kültürü', 'Halk Oyunları', 'Spor Liselerinin Spor Alanı Dersleri', 'Beden Eğitimi ve Sporla İlgili Diğer Dersler', 'Spor ve Fiziki Etkinlikler', 'Oyun ve Fiziki Etkinlikler', 'Beden Eğitimi ve Oyun', 'Oyun ve Oyun Etkinlikleri', 'Temel Spor Eğitimi', 'Spor Anatomisi ve Fizyolojisi', 'Antrenman Bilgisi', 'Antrenörlük Eğitimi', 'Sporcu Sağlığı', 'Spor Yönetimi ve Organizasyonu', 'Spor Psikolojisi ve Sosyolojisi', 'Spor ve Beslenme', 'Eğitsel Oyunlar', 'Genel Jimnastik', 'Ritim Eğitimi ve Halk Dansları', 'Atletizm', 'Takım Sporları', 'Bireysel Sporlar'] },
    { no: 8, area: 'Bilişim Teknolojileri', aliases: ['Bilişim', 'Bilişim Teknolojileri'], courses: ['Bilişim Teknolojileri Alanı Dersleri', 'Siber Güvenlik Alanı Dersleri', 'Bilgisayar Bilimi', 'Küreselleşen Toplumda İletişim Teknolojileri', 'Bilişim Teknolojileri ve Yazılım', 'Medya Okuryazarlığı', 'Robotik Kodlama', 'Yapay Zekâ Uygulamaları', 'Dijital Sanatlar', 'Programlama', 'Dijital Tasarım', 'Algoritma ve Programlama', 'Bilişim Teknolojileri Uygulamaları'] },
    { no: 9, area: 'Biyoloji', aliases: ['Biyoloji'], courses: ['Biyoloji', 'Araştırma Teknikleri', 'Araştırma Teknikleri ve İstatistik', 'Spor Anatomisi ve Fizyolojisi', 'Anatomi-Fizyoloji-Biyoloji', 'Çevre Sistemleri', 'Fen Bilimlerine Giriş', 'Fen Bilimleri', 'Çevre Eğitimi ve İklim Değişikliği', 'Bilim Uygulamaları', 'Sağlık Bilgisi ve Trafik Kültürü', 'Genetik Bilimine Giriş', 'Tıp Bilimine Giriş', 'Fen Bilimleri Uygulamaları', 'Matematik ve Bilim Uygulamaları'] },
    { no: 10, area: 'Biyomedikal Cihaz Teknolojileri', aliases: ['Biyomedikal Cihaz Teknolojileri'], courses: ['Biyomedikal Cihaz Teknolojileri Alanı Dersleri'] },
    { no: 11, area: 'Büro Yönetimi / Büro Yönetimi ve Yönetici Asistanlığı', aliases: ['Büro Yönetimi', 'Büro Yönetimi ve Yönetici Asistanlığı'], courses: ['Büro Yönetimi ve Yönetici Asistanlığı Alanı Dersleri', 'Pazarlama ve Perakende Alanı Dersleri', 'Ulaştırma Hizmetleri Alanı Dersleri', 'Bilgisayarda Hızlı Klavye Kullanımı', 'Bilgisayarda Klavye Kullanımı', 'Klavye Teknikleri', 'Hukuki Klavye Teknikleri', 'Hızlı Klavye Teknikleri', 'Girişimcilik'] },
    { no: 12, area: 'Coğrafya', aliases: ['Coğrafya'], courses: ['Coğrafya', 'Sosyal Bilgiler', 'Çevre Sistemleri', 'Sosyal Bilim Çalışmaları', 'Uluslararası İlişkiler', 'Çevre Eğitimi ve İklim Değişikliği', 'Sürdürülebilir Tarım ve Gıda Güvenliği', 'İklim, Çevre ve Yenilikçi Çözümler', 'Türk Dünyası Coğrafyası', 'Afet Bilinci', 'Şehrimiz'] },
    { no: 13, area: 'Çince', aliases: ['Çince'], courses: ['Çince', 'Meslekî Yabancı Dil (Çince)'] },
    { no: 14, area: 'Çocuk Gelişimi ve Eğitimi', aliases: ['Çocuk Gelişimi ve Eğitimi'], courses: ['Çocuk Gelişimi ve Eğitimi Alanı Dersleri', 'Erken Çocukluk ve Özel Eğitim', 'Okul Öncesi Eğitimi', 'Özel Eğitim Okul ve Sınıflarında Okul Öncesi Eğitimi'] },
    { no: 15, area: 'Denizcilik', aliases: ['Denizcilik'], courses: ['Denizcilik Alanı Dersleri', 'Güverte İşletme', 'Gemi Makineleri İşletme', 'Gemi Elektroniği ve Haberleşme', 'Balıkçılık ve Su Ürünleri'] },
    { no: 16, area: 'Din Kültürü ve Ahlâk Bilgisi', aliases: ['Din Kültürü', 'Din Kültürü ve Ahlak Bilgisi', 'Din Kültürü ve Ahlâk Bilgisi'], courses: ['Din Kültürü ve Ahlak Bilgisi', 'Kur\'an-ı Kerim', 'Peygamberimizin Hayatı', 'Temel Dinî Bilgiler', 'İmam Hatip Lisesi Meslek Dersleri', 'Temel İslam Bilimleri', 'Klasik Ahlak Metinleri', 'Türk Düşünce Tarihi', 'Din Eğitimi', 'İslam\'da Çocuk Eğitimi', 'Ahlak ve Vatandaşlık Eğitimi', 'Kültür ve Medeniyetimize Yön Verenler', 'Osmanlı Türkçesi', 'Arapça', 'Türk İslam Sanatları', 'Hüsn-i Hat Yazı Çeşitleri', 'Türk İslam Sanatı Tarihi', 'Fütüvvet', 'Ahilik Kültürü ve Girişimcilik'], note: 'İHL Meslek Dersleri, Osmanlı Türkçesi ve Arapça vb. dersler İlahiyat/İslami İlimler mezunları için aylık karşılığı kapsamındadır.' },
    { no: 18, area: 'El Sanatları Teknolojisi', aliases: ['El Sanatları Teknolojisi', 'El Sanatları', 'Nakış'], courses: ['El Sanatları Teknolojisi Alanı Dersleri', 'Geleneksel Sanatlar', 'Plastik Sanatlar Temel Dersleri', 'El Sanatları Uygulamaları', 'Paketleme Uygulamaları'] },
    { no: 19, area: 'Elektrik-Elektronik Teknolojisi', aliases: ['Elektrik-Elektronik Teknolojisi', 'Elektrik', 'Elektronik'], courses: ['Elektrik-Elektronik Teknolojisi Alanı Dersleri', 'Uçak Elektroniği', 'Raylı Sistemler Elektrik-Elektronik', 'Biyomedikal Cihaz Teknolojileri Alanı Dersleri'] },
    { no: 20, area: 'Endüstriyel Otomasyon Teknolojileri', aliases: ['Endüstriyel Otomasyon Teknolojileri'], courses: ['Endüstriyel Otomasyon Teknolojileri Alanı Dersleri'] },
    { no: 21, area: 'Felsefe', aliases: ['Felsefe'], courses: ['Felsefe', 'Sosyoloji', 'Mantık', 'Psikoloji', 'Demokrasi ve İnsan Hakları', 'Bilgi Kuramı', 'Düşünme Eğitimi', 'Antropoloji', 'Sosyal Bilim Çalışmaları', 'İnsan Hakları, Vatandaşlık ve Demokrasi', 'Türk Düşünce Tarihi', 'Türk Sosyal Hayatında Aile', 'Klasik Ahlak Metinleri'] },
    { no: 22, area: 'Fen Bilimleri', aliases: ['Fen Bilimleri', 'Fen Bilgisi'], courses: ['Fen Bilimleri', 'Fizik', 'Kimya', 'Biyoloji', 'Tarım', 'Trafik Güvenliği', 'Bilim Uygulamaları', 'Çevre Eğitimi ve İklim Değişikliği', 'Astronomi ve Uzay Bilimleri', 'Fen Bilimleri Uygulamaları', 'Matematik ve Bilim Uygulamaları', 'Sağlık Bilgisi ve Trafik Kültürü'] },
    { no: 23, area: 'Fizik', aliases: ['Fizik'], courses: ['Fizik', 'Fizik Uygulamaları', 'Astronomi ve Uzay Bilimleri', 'Araştırma Teknikleri', 'Araştırma Teknikleri ve İstatistik', 'Fen Bilimlerine Giriş', 'Fen Bilimleri', 'Bilim Uygulamaları', 'Çevre Eğitimi ve İklim Değişikliği', 'Fen Bilimleri Uygulamaları', 'Matematik ve Bilim Uygulamaları'] },
    { no: 24, area: 'Fransızca', aliases: ['Fransızca', 'İkinci Yabancı Dil'], courses: ['Fransızca', 'Meslekî Yabancı Dil (Fransızca)', 'İkinci Yabancı Dil'] },
    { no: 25, area: 'Gazetecilik', aliases: ['Gazetecilik', 'Medya ve İletişim'], courses: ['Gazetecilik Alanı Dersleri', 'Küreselleşen Toplumda İletişim Teknolojileri', 'Medya Okuryazarlığı', 'Sosyal Medya'] },
    { no: 26, area: 'Gemi Yapımı', aliases: ['Gemi Yapımı'], courses: ['Gemi Yapımı Alanı Dersleri'] },
    { no: 27, area: 'Gıda Teknolojisi', aliases: ['Gıda Teknolojisi'], courses: ['Gıda Teknolojisi Alanı Dersleri'] },
    { no: 28, area: 'Giyim Üretim Teknolojisi / Moda Tasarım Teknolojileri', aliases: ['Moda Tasarım Teknolojileri', 'Giyim Üretim Teknolojisi'], courses: ['Moda Tasarım Teknolojileri Alanı Dersleri', 'El Sanatları Uygulamaları'] },
    { no: 29, area: 'Görsel Sanatlar', aliases: ['Görsel Sanatlar', 'Resim'], courses: ['Görsel Sanatlar', 'Sanat Tarihi', 'Görme Engelliler Okulları Modelaj-İş', 'Güzel Sanatlar Liselerinin Görsel Sanatlar Alanı Dersleri', 'Diğer Alanların Görsel Sanatlar ile İlgili Dersleri', 'Ebru', 'Görsel Sanatlar ve El Becerileri', 'Geleneksel Sanatlar', 'Geleneksel Türk Sanatları', 'Desen', 'İki Boyutlu Sanat Atölye', 'Üç Boyutlu Sanat Atölye', 'İmgesel Resim', 'Estetik', 'Temel Sanat Eğitimi', 'Genel Sanat Tarihi', 'Türk İslam Sanatı Tarihi', 'Sanat Eserlerini İnceleme', 'Grafik Tasarım'] },
    { no: 30, area: 'Grafik ve Fotoğraf', aliases: ['Grafik ve Fotoğraf'], courses: ['Grafik ve Fotoğraf Alanı Dersleri', 'Grafik Tasarım', 'Fotoğrafçılık Uygulamaları'] },
    { no: 31, area: 'Güzellik Hizmetleri', aliases: ['Güzellik Hizmetleri', 'Güzellik ve Saç Bakım Hizmetleri'], courses: ['Güzellik Hizmetleri Alanı Dersleri', 'Güzellik ve Saç Bakım Uygulamaları'] },
    { no: 32, area: 'Halkla İlişkiler ve Organizasyon Hizmetleri', aliases: ['Halkla İlişkiler', 'Medya ve İletişim'], courses: ['Halkla İlişkiler Alanı Dersleri', 'Küreselleşen Toplumda İletişim Teknolojileri', 'Medya Okuryazarlığı'] },
    { no: 33, area: 'Harita-Tapu-Kadastro', aliases: ['Harita-Tapu-Kadastro'], courses: ['Harita-Tapu-Kadastro Alanı Dersleri'] },
    { no: 34, area: 'Hasta ve Yaşlı Hizmetleri', aliases: ['Hasta ve Yaşlı Hizmetleri'], courses: ['Hasta ve Yaşlı Hizmetleri Alanı Dersleri'] },
    { no: 35, area: 'Hayvan Yetiştiriciliği ve Sağlığı', aliases: ['Hayvan Yetiştiriciliği ve Sağlığı', 'Hayvan Sağlığı'], courses: ['Hayvan Yetiştiriciliği ve Sağlığı Alanı Dersleri', 'Hayvancılık Uygulamaları'] },
    { no: 37, area: 'İlköğretim Matematik', aliases: ['İlköğretim Matematik', 'Matematik'], courses: ['İlköğretim Matematik', 'Matematik', 'Matematik Uygulamaları', 'Matematik ve Bilim Uygulamaları'] },
    { no: 38, area: 'İmam-Hatip Lisesi Meslek Dersleri', aliases: ['Meslek Dersleri (İHL)', 'İmam-Hatip Lisesi Meslek Dersleri', 'İHL Meslek Dersleri'], courses: ['İmam Hatip Lisesi Meslek Dersleri', 'Temel İslam Bilimleri', 'Siyer', 'Fıkıh', 'Tefsir', 'Hadis', 'Akaid', 'Kelam', 'Dinler Tarihi', 'Hitabet ve Mesleki Uygulama', 'Klasik Ahlak Metinleri', 'Türk Düşünce Tarihi', 'Din Eğitimi', 'İslam\'da Çocuk Eğitimi', 'Ahlak ve Vatandaşlık Eğitimi', 'Kültür ve Medeniyetimize Yön Verenler', 'Osmanlı Türkçesi', 'Arapça', 'Mesleki Arapça', 'Din Kültürü ve Ahlak Bilgisi', 'Kur\'an-ı Kerim', 'Peygamberimizin Hayatı', 'Temel Dinî Bilgiler', 'Türk İslam Sanatları', 'Hüsn-i Hat Yazı Çeşitleri', 'Türk İslam Sanatı Tarihi', 'Fütüvvet', 'Ahilik Kültürü ve Girişimcilik'] },
    { no: 39, area: 'İngilizce', aliases: ['İngilizce', 'Yabancı Dil'], courses: ['İngilizce', 'Yabancı Dil', 'Birinci Yabancı Dil', 'Yabancı Dil (seçmeli)', 'Meslekî Yabancı Dil (İngilizce)'] },
    { no: 40, area: 'İnşaat Teknolojisi', aliases: ['İnşaat Teknolojisi'], courses: ['İnşaat Teknolojisi Alanı Dersleri', 'Raylı Sistemler Yol', 'Harita Kadastro'] },
    { no: 41, area: 'İspanyolca', aliases: ['İspanyolca'], courses: ['İspanyolca', 'Mesleki Yabancı Dil (İspanyolca)', 'İkinci Yabancı Dil'] },
    { no: 42, area: 'İtalyanca', aliases: ['İtalyanca'], courses: ['İtalyanca', 'Mesleki Yabancı Dil (İtalyanca)', 'İkinci Yabancı Dil'] },
    { no: 43, area: 'İtfaiyecilik ve Yangın Güvenliği', aliases: ['İtfaiyecilik ve Yangın Güvenliği'], courses: ['İtfaiyecilik ve Yangın Güvenliği Alanı Dersleri'] },
    { no: 44, area: 'Japonca', aliases: ['Japonca'], courses: ['Japonca', 'Mesleki Yabancı Dil (Japonca)'] },
    { no: 45, area: 'Kimya / Kimya Teknolojisi', aliases: ['Kimya', 'Kimya Teknolojisi'], courses: ['Kimya', 'Kimya Uygulamaları', 'Araştırma Teknikleri', 'Araştırma Teknikleri ve İstatistik', 'Fen Bilimlerine Giriş', 'Fen Bilimleri', 'Seramik Kimyası', 'Atık Sular Bilgisi', 'Kâğıt Üretimi', 'Bilim Uygulamaları', 'Çevre Eğitimi ve İklim Değişikliği', 'Fen Bilimleri Uygulamaları', 'Matematik ve Bilim Uygulamaları', 'Kimya Teknolojisi Alanı Dersleri', 'Laboratuvar Hizmetleri Alanı Dersleri'] },
    { no: 46, area: 'Konaklama ve Seyahat Hizmetleri', aliases: ['Konaklama ve Seyahat Hizmetleri'], courses: ['Konaklama ve Seyahat Hizmetleri Alanı Dersleri', 'Yiyecek İçecek Servis', 'Pazarlama ve Perakende Alanı Dersleri', 'Girişimcilik', 'Ekonomi', 'İşletme'] },
    { no: 47, area: 'Kuyumculuk Teknolojisi', aliases: ['Kuyumculuk Teknolojisi'], courses: ['Kuyumculuk Teknolojisi Alanı Dersleri'] },
    { no: 48, area: 'Laboratuvar Hizmetleri', aliases: ['Laboratuvar Hizmetleri'], courses: ['Laboratuvar Hizmetleri Alanı Dersleri'] },
    { no: 49, area: 'Makine ve Tasarım Teknolojisi', aliases: ['Makine Teknolojisi', 'Makine ve Tasarım Teknolojisi'], courses: ['Makine ve Tasarım Teknolojisi Alanı Dersleri', 'Mikromekanik ve Saatçilik'] },
    { no: 50, area: 'Matbaa Teknolojisi', aliases: ['Matbaa Teknolojisi', 'Matbaa'], courses: ['Matbaa Teknolojisi Alanı Dersleri', 'Matbaa Uygulamaları'] },
    { no: 51, area: 'Matematik', aliases: ['Matematik'], courses: ['Matematik', 'Meslekî Matematik', 'İlköğretim Matematik', 'İstatistik', 'Araştırma Teknikleri', 'Araştırma Teknikleri ve İstatistik', 'Matematik Uygulamaları', 'Temel Matematik', 'Matematik ve Bilim Uygulamaları', 'Hazırlık Sınıfı Matematik'] },
    { no: 52, area: 'Metal Teknolojisi', aliases: ['Metal Teknolojisi'], courses: ['Metal Teknolojisi Alanı Dersleri'] },
    { no: 53, area: 'Metalürji Teknolojisi', aliases: ['Metalürji Teknolojisi'], courses: ['Metalürji Teknolojisi Alanı Dersleri'] },
    { no: 55, area: 'Mobilya ve İç Mekân Tasarımı', aliases: ['Mobilya ve İç Mekân Tasarımı'], courses: ['Mobilya ve İç Mekân Tasarımı Alanı Dersleri', 'Mobilya Dekorasyon Uygulamaları'] },
    { no: 56, area: 'Motorlu Araçlar Teknolojisi', aliases: ['Motorlu Araçlar Teknolojisi'], courses: ['Motorlu Araçlar Teknolojisi Alanı Dersleri'] },
    { no: 57, area: 'Muhasebe ve Finansman', aliases: ['Muhasebe ve Finansman', 'Ekonomi / İşletme'], courses: ['Muhasebe ve Finansman Alanı Dersleri', 'Pazarlama ve Perakende Alanı Dersleri', 'Lojistik', 'Girişimcilik', 'Ekonomi', 'İşletme'] },
    { no: 58, area: 'Müzik', aliases: ['Müzik'], courses: ['Müzik', 'Müzik Alt Alanı', 'Sanat Etkinlikleri', 'Güzel Sanatlar Liselerinin Müzik Alanı Dersleri', 'Diğer Alanların Müzik Alanı ile İlgili Dersleri', 'Müzik ve Oyun', 'Halk Oyunları', 'Batı Müziği Teori ve Uygulaması', 'Türk Müziği Teori ve Uygulaması', 'Çalgı Eğitimi', 'Piyano', 'Koro ve Repertuvar', 'Çalgı Toplulukları', 'Bireysel Ses Eğitimi'] },
    { no: 59, area: 'Müzik Aletleri Yapımı', aliases: ['Müzik Aletleri Yapımı'], courses: ['Müzik Aletleri Yapımı Alanı Dersleri'] },
    { no: 60, area: 'Okul Öncesi', aliases: ['Okul Öncesi'], courses: ['Okul Öncesi Eğitimi', 'Özel Eğitim Okul ve Sınıflarında Okul Öncesi Eğitimi'] },
    { no: 62, area: 'Özel Eğitim', aliases: ['Özel Eğitim'], courses: ['Özel Eğitim Uygulamaları', 'Destek Eğitim Odası', 'Bağımsız Yaşam Becerileri', 'Toplumsal Uyum ve Mesleki Beceriler', 'İş ve Beceri Uygulamaları'] },
    { no: 63, area: 'Pazarlama ve Perakende', aliases: ['Pazarlama ve Perakende', 'Ekonomi / İşletme'], courses: ['Pazarlama ve Perakende Alanı Dersleri', 'Lojistik', 'Dış Ticaret', 'Ekonomi', 'İşletme', 'Girişimcilik'] },
    { no: 64, area: 'Plastik Teknolojisi', aliases: ['Plastik Teknolojisi'], courses: ['Plastik Teknolojisi Alanı Dersleri'] },
    { no: 65, area: 'Psikoloji', aliases: ['Psikoloji'], courses: ['Psikoloji', 'Eğitim Psikolojisi', 'Sosyoloji', 'Felsefe', 'Mantık', 'Temel Yaşam Becerileri'], note: 'Felsefe (16 kredi) ve Mantık (8 kredi) dersleri için transkript şartı bulunur.' },
    { no: 66, area: 'Radyo-Televizyon', aliases: ['Radyo-Televizyon', 'Medya ve İletişim'], courses: ['Radyo-Televizyon Alanı Dersleri', 'Medya Okuryazarlığı'] },
    { no: 67, area: 'Raylı Sistemler Teknolojisi', aliases: ['Raylı Sistemler Teknolojisi'], courses: ['Raylı Sistemler Teknolojisi Alanı Dersleri'] },
    { no: 68, area: 'Rehberlik', aliases: ['Rehberlik', 'Rehberlik ve Psikolojik Danışmanlık'], courses: ['Rehberlik', 'Rehberlik ve Yönlendirme', 'Rehberlik ve Kariyer Planlama'] },
    { no: 69, area: 'Rusça', aliases: ['Rusça'], courses: ['Rusça', 'Mesleki Yabancı Dil (Rusça)', 'İkinci Yabancı Dil'] },
    { no: 70, area: 'Sağlık / Sağlık Hizmetleri', aliases: ['Sağlık Hizmetleri', 'Sağlık'], courses: ['Sağlık Hizmetleri Alanı Dersleri', 'Hasta ve Yaşlı Bakımı', 'Sağlık Bilgisi ve Trafik Kültürü'] },
    { no: 71, area: 'Sağlık Bilgisi', aliases: ['Sağlık Bilgisi'], courses: ['Sağlık Bilgisi ve Trafik Kültürü'] },
    { no: 72, area: 'Sanat Tarihi', aliases: ['Sanat Tarihi'], courses: ['Sanat Tarihi', 'Restorasyon Dal Dersleri', 'Müze Eğitimi', 'Türk Resim Heykel Sanatı', 'Çağdaş Dünya Sanatı Tarihi', 'Türk İslam Sanatı Tarihi', 'Genel Sanat Tarihi', 'Şehrimiz'] },
    { no: 73, area: 'Sanat ve Tasarım / Plastik Sanatlar', aliases: ['Sanat ve Tasarım', 'Plastik Sanatlar'], courses: ['Plastik Sanatlar Alanı Dersleri', 'El Sanatları Uygulamaları'] },
    { no: 74, area: 'Seramik ve Cam Teknolojisi', aliases: ['Seramik ve Cam Teknolojisi'], courses: ['Seramik ve Cam Teknolojisi Alanı Dersleri'] },
    { no: 75, area: 'Sınıf Öğretmenliği', aliases: ['Sınıf Öğretmenliği'], courses: ['İlkokulların 1-4. Sınıf Dersleri', 'Hayat Bilgisi', 'Türkçe', 'Matematik', 'Fen Bilimleri', 'Sosyal Bilgiler', 'Görsel Sanatlar', 'Müzik', 'Beden Eğitimi ve Oyun', 'Trafik Güvenliği', 'İnsan Hakları, Vatandaşlık ve Demokrasi', 'Serbest Etkinlikler', 'Şehrimiz'] },
    { no: 76, area: 'Sosyal Bilgiler', aliases: ['Sosyal Bilgiler'], courses: ['Sosyal Bilgiler', 'Tarih', 'Coğrafya', 'T.C. İnkılap Tarihi ve Atatürkçülük', 'Türk Eğitim Tarihi', 'Çağdaş Türk ve Dünya Tarihi', 'Demokrasi ve İnsan Hakları', 'Halk Kültürü', 'Düşünme Eğitimi', 'Medya Okuryazarlığı', 'İnsan Hakları, Vatandaşlık ve Demokrasi', 'Türk Kültür ve Medeniyet Tarihi', 'İslam Kültür ve Medeniyeti', 'İslam Bilim Tarihi', 'Ortak Türk Tarihi', 'Hukuk ve Adalet', 'Çevre Eğitimi ve İklim Değişikliği', 'Türk Sosyal Hayatında Aile', 'Afet Bilinci', 'Temel Yaşam Becerileri', 'Kültür ve Medeniyetimize Yön Verenler', 'Ahlak ve Vatandaşlık Eğitimi', 'Masal ve Destanlarımız', 'Şehrimiz'] },
    { no: 77, area: 'Tarım Teknolojileri / Tarım', aliases: ['Tarım Teknolojileri', 'Tarım'], courses: ['Tarım Alanı Dersleri', 'Tarım Teknolojileri Uygulamaları'] },
    { no: 78, area: 'Tarih', aliases: ['Tarih'], courses: ['Tarih', 'T.C. İnkılap Tarihi ve Atatürkçülük', 'İslam Tarihi', 'Türk Eğitim Tarihi', 'Demokrasi ve İnsan Hakları', 'Sosyal Bilgiler', 'Halk Kültürü', 'Çağdaş Türk ve Dünya Tarihi', 'Sosyal Bilim Çalışmaları', 'Uluslararası İlişkiler', 'İnsan Hakları, Vatandaşlık ve Demokrasi', 'Türk Kültür ve Medeniyet Tarihi', 'İslam Kültür ve Medeniyeti', 'İslam Bilim Tarihi', 'Ortak Türk Tarihi', 'Osmanlı Türkçesi', 'Türk Düşünce Tarihi', 'Türk Sosyal Hayatında Aile', 'Kültür ve Medeniyetimize Yön Verenler', 'Masal ve Destanlarımız', 'Şehrimiz', 'Fütüvvet', 'Ahilik Kültürü ve Girişimcilik'] },
    { no: 80, area: 'Teknoloji ve Tasarım', aliases: ['Teknoloji Tasarım', 'Teknoloji ve Tasarım'], courses: ['Teknoloji ve Tasarım', 'El Sanatları Uygulamaları', 'Paketleme Uygulamaları'] },
    { no: 81, area: 'Tekstil Teknolojisi', aliases: ['Tekstil Teknolojisi'], courses: ['Tekstil Teknolojisi Alanı Dersleri'] },
    { no: 82, area: 'Tesisat Teknolojisi ve İklimlendirme', aliases: ['Tesisat Teknolojisi ve İklimlendirme'], courses: ['Tesisat Teknolojisi ve İklimlendirme Alanı Dersleri'] },
    { no: 83, area: 'Türkçe', aliases: ['Türkçe'], courses: ['Türkçe', 'Çocuk Edebiyatı', 'Türk Dili ve Edebiyatı', 'Halk Kültürü', 'Düşünme Eğitimi', 'Medya Okuryazarlığı', 'Okuma Becerileri', 'Yazarlık ve Yazma Becerileri', 'İletişim ve Sunum Becerileri', 'Osmanlı Türkçesi', 'Diksiyon ve Hitabet', 'Drama', 'Masal ve Destanlarımız', 'Kültür ve Medeniyetimize Yön Verenler', 'Şehrimiz'] },
    { no: 84, area: 'Türk Dili ve Edebiyatı', aliases: ['Türk Dili ve Edebiyatı', 'Edebiyat'], courses: ['Türk Dili ve Edebiyatı', 'Hazırlık Sınıfı Türk Dili ve Edebiyatı', 'Türkçe', 'Drama', 'Çocuk Edebiyatı', 'Halk Kültürü', 'Diksiyon ve Hitabet', 'Osmanlı Türkçesi', 'Okuma Becerileri', 'Yazarlık ve Yazma Becerileri', 'İletişim ve Sunum Becerileri', 'Klasik Ahlak Metinleri', 'Metin Tahlilleri', 'Edebiyat Uygulamaları', 'Ortak Türk Edebiyatı', 'Masal ve Destanlarımız', 'Kültür ve Medeniyetimize Yön Verenler', 'Şehrimiz', 'Fütüvvet'] },
    { no: 85, area: 'Uçak Bakım', aliases: ['Uçak Bakım'], courses: ['Uçak Bakım Alanı Dersleri'] },
    { no: 86, area: 'Ulaştırma Hizmetleri', aliases: ['Ulaştırma Hizmetleri'], courses: ['Ulaştırma Hizmetleri Alanı Dersleri', 'Lojistik', 'Sivil Havacılık'] },
    { no: 87, area: 'Yenilenebilir Enerji Teknolojileri', aliases: ['Yenilenebilir Enerji Teknolojileri'], courses: ['Yenilenebilir Enerji Teknolojileri Alanı Dersleri'] },
    { no: 88, area: 'Yiyecek İçecek Hizmetleri', aliases: ['Yiyecek İçecek Hizmetleri'], courses: ['Yiyecek İçecek Hizmetleri Alanı Dersleri'] },
    { no: 89, area: 'Yaşayan Diller ve Lehçeler', aliases: ['Yaşayan Diller ve Lehçeler'], courses: ['Yaşayan Diller ve Lehçeler'] },
    { no: 91, area: 'Maden Teknolojisi', aliases: ['Maden Teknolojisi'], courses: ['Maden Teknolojisi Alanı Dersleri'] },
    { no: 92, area: 'Farsça', aliases: ['Farsça'], courses: ['Farsça', 'Meslekî Yabancı Dil (Farsça)'] },
    { no: 93, area: 'Korece', aliases: ['Korece'], courses: ['Korece', 'Meslekî Yabancı Dil (Korece)'] },
    { no: 94, area: 'Geleneksel Türk Sanatları', aliases: ['Geleneksel Türk Sanatları'], courses: ['Geleneksel Türk Sanatları', 'Geleneksel Sanatlar', 'Plastik Sanatlar Temel Dersleri'] },
    { no: 95, area: 'Tiyatro', aliases: ['Tiyatro'], courses: ['Güzel Sanatlar Liselerinin Tiyatro Alanı Dersleri', 'Tiyatro ve Drama Dersleri', 'Drama', 'Oyunculuk', 'Hareket', 'Ses ve Konuşma', 'Tiyatro Tarihi', 'Dramaturji', 'Oyun Çalışması'] },
    { no: 96, area: 'Bilim Tarihi', aliases: ['Bilim Tarihi'], courses: ['Türk Düşünce Tarihi', 'İslam Bilim Tarihi', 'Düşünme Eğitimi', 'Sosyal Bilim Çalışmaları', 'Kültür ve Medeniyetimize Yön Verenler', 'İslam Kültür ve Medeniyeti'] },
    { no: 97, area: 'Bilgisayar ve Öğretim Teknolojileri', aliases: ['Bilgisayar ve Öğretim Teknolojileri', 'Bilişim', 'BÖTE'], courses: ['Bilgisayar Bilimi', 'Küreselleşen Toplumda İletişim Teknolojileri', 'Bilişim Teknolojileri ve Yazılım', 'Medya Okuryazarlığı', 'Robotik Kodlama', 'Yapay Zekâ Uygulamaları', 'Dijital Sanatlar'] }
  ];

  /* Sayfa 44-45 Özel Açıklamalar: Tüm Alan / Sertifikalı / Öncelikli Dersler */
  const TTKB_SPECIAL_COURSES = [
    { re: /rehberlik|kariyer planlama|sosyal etkinlik/, allTeachers: true, cert: false, note: 'TTKB Açıklama (Sf. 44): Kurumda görev yapan bütün alan öğretmenleri tarafından okutulur.' },
    { re: /proje tasarimi ve uygulamalari/, allTeachers: true, cert: true, note: 'TTKB Açıklama (Sf. 44): Bakanlıkça belirlenen eğitimi/sertifikayı alan tüm alan öğretmenleri okutabilir.' },
    { re: /satranc/, allTeachers: true, cert: true, note: 'TTKB Açıklama (Sf. 44): Bakanlıkça açılan satranç kursu belgesine sahip tüm alan öğretmenleri okutabilir.' },
    { re: /zeka oyunlari/, allTeachers: true, cert: true, note: 'TTKB Açıklama (Sf. 44): Zekâ Oyunları dersi aldığını belgelendiren veya sertifika sahibi tüm alan öğretmenleri okutabilir.' },
    { re: /adabi ?muaseret|adabi muaseret/, allTeachers: true, cert: true, note: 'TTKB Açıklama (Sf. 44): İlgili Bakanlık eğitimini/sertifikasını alan tüm alan öğretmenleri okutabilir.' },
    { re: /gorgu kurallari ve nezaket/, allTeachers: true, cert: true, note: 'TTKB Açıklama (Sf. 44): İlgili Bakanlık eğitimini/sertifikasını alan tüm alan öğretmenleri okutabilir.' },
    { re: /okul temelli sosyal sorumluluk/, allTeachers: true, cert: true, note: 'TTKB Açıklama (Sf. 44): İlgili Bakanlık eğitimini/sertifikasını alan tüm alan öğretmenleri okutabilir.' },
    { re: /drama/, allTeachers: true, cert: true, preferredAreas: ['Tiyatro', 'Türkçe', 'Türk Dili ve Edebiyatı'], note: 'TTKB Açıklama (Sf. 44): Öncelikle Drama/Oyunculuk mezunları, Türkçe ve TDE öğretmenleri ile Drama sertifikalı tüm alan öğretmenleri okutabilir.' },
    { re: /turk islam sanatlari|husn i hat|husnuhat|tezhip/, allTeachers: true, cert: true, preferredAreas: ['Din Kültürü ve Ahlâk Bilgisi', 'İmam-Hatip Lisesi Meslek Dersleri', 'Görsel Sanatlar', 'Geleneksel Türk Sanatları'], note: 'TTKB Açıklama (Sf. 44): Sertifikası olan veya lisans/lisansüstünde bu dersi alan tüm alan öğretmenleri okutabilir.' },
    { re: /oyun ve oyun etkinlikleri/, allTeachers: true, cert: true, preferredAreas: ['Beden Eğitimi'], note: 'TTKB Açıklama (Sf. 44): İlgili modül sertifikası olan öğretmenler, ihtiyaç halinde Beden Eğitimi öğretmenleri okutur.' },
    { re: /geleneksel sanatlar/, allTeachers: false, cert: true, preferredAreas: ['Görsel Sanatlar', 'El Sanatları Teknolojisi', 'Geleneksel Türk Sanatları'], note: 'TTKB Açıklama (Sf. 44): Çizelgede belirtilen alan öğretmenleri, ihtiyaç halinde sertifikalı öğretmenler okutur.' },
    { re: /sehrimiz/, allTeachers: false, cert: false, preferredAreas: ['Sınıf Öğretmenliği', 'Türkçe', 'Türk Dili ve Edebiyatı', 'Sosyal Bilgiler', 'Tarih', 'Coğrafya', 'Sanat Tarihi'], note: 'TTKB Açıklama (Sf. 44): Sınıf Öğretmeni, Türkçe, TDE, Sosyal Bilgiler, Tarih, Coğrafya ve Sanat Tarihi öğretmenleri okutur.' },
    { re: /saglik bilgisi ve trafik kulturu/, allTeachers: false, cert: false, preferredAreas: ['Sağlık Bilgisi', 'Sağlık / Sağlık Hizmetleri', 'Beden Eğitimi', 'Biyoloji', 'Fen Bilimleri'], note: 'TTKB Açıklama (Sf. 44): Sağlık Bilgisi/Hizmetleri, ihtiyaç halinde Beden Eğitimi, Biyoloji ve Fen Bilimleri öğretmenleri okutur.' },
    { re: /halk oyunlari/, allTeachers: false, cert: false, preferredAreas: ['Müzik', 'Beden Eğitimi'], note: 'TTKB Açıklama (Sf. 44): Öncelikle Müzik alanı, ihtiyaç halinde Beden Eğitimi öğretmenleri okutur.' },
    { re: /futuvvet/, allTeachers: false, cert: false, preferredAreas: ['Din Kültürü ve Ahlâk Bilgisi', 'İmam-Hatip Lisesi Meslek Dersleri', 'Tarih', 'Türk Dili ve Edebiyatı'], note: 'TTKB Açıklama (Sf. 44): Din Kültürü, Tarih ve Türk Dili ve Edebiyatı öğretmenleri (ihtiyaç halinde atölye/lab) okutur.' },
    { re: /ahilik kulturu/, allTeachers: false, cert: false, preferredAreas: ['Tarih', 'Din Kültürü ve Ahlâk Bilgisi', 'İmam-Hatip Lisesi Meslek Dersleri'], note: 'TTKB Açıklama (Sf. 44): Öncelikle Tarih ve Din Kültürü öğretmenleri okutur.' }
  ];

  // Hızlı arama için normalize edilmiş indeksler
  const _areaIndex = TTKB_AREAS.map(rec => ({
    ...rec,
    normArea: ttkbNorm(rec.area),
    normAliases: (rec.aliases || []).map(ttkbNorm),
    normCourses: (rec.courses || []).map(c => ({ raw: c, norm: ttkbNorm(c) }))
  }));

  function courseMatchesEntry(normCourse, entryNorm) {
    if (!normCourse || !entryNorm) return false;
    if (normCourse === entryNorm) return true;
    // "Şehrimiz İstanbul" -> "sehrimiz" gibi başlangıç eşleşmesi
    if (asciiFold(entryNorm) === 'sehrimiz' && asciiFold(normCourse).startsWith('sehrimiz')) return true;
    // Seçmeli ön eki (ör. "seçmeli türkçe" -> "türkçe") veya "kur an ı kerim" yazım farkı
    const stripSec = s => s.replace(/^seçmeli\s+/, '').trim();
    if (stripSec(normCourse) === stripSec(entryNorm)) return true;
    // "Beden Eğitimi ve Spor / Görsel Sanatlar / Müzik" gibi birleşik ders adları (tam kelime/parça eşleşmesi)
    const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (entryNorm.length >= 6 && normCourse.length > entryNorm.length) {
      if (new RegExp('(?:^|\\s)' + escRe(entryNorm) + '(?:$|\\s)').test(normCourse)) return true;
    }
    return false;
  }

  const _areasCache = new Map();
  const _courseAreasCache = new Map();
  const _checkCourseCache = new Map();

  function ttkbAreasForBranch(branchName) {
    const key = String(branchName || '');
    if (_areasCache.has(key)) return _areasCache.get(key);
    const nb = ttkbNorm(branchName);
    let res;
    if (!nb || nb === 'diger') {
      res = [];
    } else {
      const exact = _areaIndex.filter(a => a.normArea === nb || a.normAliases.includes(nb));
      res = exact.length ? exact : _areaIndex.filter(a => a.normArea.includes(nb) || nb.includes(a.normArea));
    }
    if (_areasCache.size > 1000) _areasCache.clear();
    _areasCache.set(key, res);
    return res;
  }

  function ttkbCoursesForBranch(branchName) {
    const areas = ttkbAreasForBranch(branchName);
    if (!areas.length) return { found: false, areas: [], courses: [], notes: [] };
    const seen = new Set();
    const courses = [];
    const notes = [];
    for (const a of areas) {
      for (const c of a.courses) {
        const nc = ttkbNorm(c);
        if (!seen.has(nc)) {
          seen.add(nc);
          courses.push(c);
        }
      }
      if (a.note) notes.push(a.note);
    }
    return {
      found: true,
      areas: areas.map(a => ({ no: a.no, area: a.area })),
      courses,
      notes
    };
  }

  function ttkbEligibleAreasForCourse(courseName) {
    const key = String(courseName || '');
    if (_courseAreasCache.has(key)) return _courseAreasCache.get(key);
    const nc = ttkbNorm(courseName);
    if (!nc) return { areas: [], special: null };
    const primary = [];
    const secondary = [];
    const seen = new Set();
    for (const a of _areaIndex) {
      if (a.normCourses.some(c => courseMatchesEntry(nc, c.norm))) {
        if (!seen.has(a.no)) {
          seen.add(a.no);
          const item = { no: a.no, area: a.area };
          if (a.normArea === nc || a.normAliases.includes(nc)) primary.push(item);
          else secondary.push(item);
        }
      }
    }
    const matched = primary.concat(secondary);
    const nca = asciiFold(nc);
    const special = TTKB_SPECIAL_COURSES.find(sp => sp.re.test(nca)) || null;
    if (special && special.preferredAreas) {
      for (const pa of special.preferredAreas) {
        const found = _areaIndex.find(a => a.normArea === ttkbNorm(pa) || a.normAliases.includes(ttkbNorm(pa)));
        if (found && !seen.has(found.no)) {
          seen.add(found.no);
          matched.push({ no: found.no, area: found.area });
        }
      }
    }
    const out = { areas: matched, special };
    if (_courseAreasCache.size > 2000) _courseAreasCache.clear();
    _courseAreasCache.set(key, out);
    return out;
  }

  /**
   * Öğretmenin ana branşına göre belirli bir dersi MEB TTKB 9 Sayılı Karar
   * kapsamında aylık karşılığı okutup okutamayacağını değerlendirir.
   * Asla yasak koymaz; yalnızca doğru bilgi ve rehberlik döndürür.
   */
  function ttkbCheckCourse(branchName, courseName, defaultSubjBranch) {
    const cacheKey = `${branchName || ''}\u0001${courseName || ''}\u0001${defaultSubjBranch || ''}`;
    if (_checkCourseCache.has(cacheKey)) return _checkCourseCache.get(cacheKey);
    const saveCache = val => {
      if (_checkCourseCache.size > 6000) _checkCourseCache.clear();
      _checkCourseCache.set(cacheKey, val);
      return val;
    };

    const nb = ttkbNorm(branchName);
    const nc = ttkbNorm(courseName);
    const nd = ttkbNorm(defaultSubjBranch);
    if (!nb || !nc) return saveCache({ eligible: false, kind: 'outside', reason: '', suggestedAreas: [] });

    // 1. Doğrudan aynı branş
    if (nd && nb === nd) {
      return saveCache({ eligible: true, kind: 'direct', reason: 'Doğrudan ana branşı.' });
    }

    const teacherAreas = ttkbAreasForBranch(branchName);
    const courseInfo = ttkbEligibleAreasForCourse(courseName);

    // 2. TTKB 9 Sayılı Karar Ek Çizelge "Okutacağı Dersler" eşleşmesi
    for (const a of teacherAreas) {
      const hit = a.normCourses.find(c => courseMatchesEntry(nc, c.norm));
      if (hit) {
        return saveCache({
          eligible: true,
          kind: 'ttkb',
          areaNo: a.no,
          areaName: a.area,
          matchedCourse: hit.raw,
          reason: `TTKB 9 Sayılı Karar (Sıra ${a.no} · ${a.area}): "${hit.raw}" dersi aylık karşılığı okutulabilir.`,
          note: a.note || (courseInfo.special ? courseInfo.special.note : '')
        });
      }
    }

    // 3. Sayfa 44 Özel Açıklamalar — Tüm alan öğretmenleri / Sertifikalı dersler
    if (courseInfo.special && courseInfo.special.allTeachers) {
      return saveCache({
        eligible: true,
        kind: courseInfo.special.cert ? 'all_cert' : 'all_any',
        reason: courseInfo.special.note,
        note: courseInfo.special.note
      });
    }

    // 4. TTKB listesinde yok — ancak kullanıcı yine de atayabilir (rehberlik bilgisi ver)
    const sug = courseInfo.areas.map(a => a.area).slice(0, 6);
    const reason = sug.length
      ? `TTKB 9 Sayılı Karar'da "${courseName}" dersi ${branchName} alanı listesinde yer almıyor (Çizelgede okutabilen alanlar: ${sug.join(', ')}). İsterseniz yine de atayabilirsiniz.`
      : `TTKB 9 Sayılı Karar'da "${courseName}" dersi için ${branchName} alanında doğrudan eşleşme yok; isterseniz yine de atayabilirsiniz.`;
    return saveCache({
      eligible: false,
      kind: 'outside',
      suggestedAreas: sug,
      reason,
      note: courseInfo.special ? courseInfo.special.note : ''
    });
  }

  function ttkbAllCourses() {
    const seen = new Map();
    for (const a of TTKB_AREAS) {
      for (const c of (a.courses || [])) {
        const nc = ttkbNorm(c);
        if (nc && !seen.has(nc)) seen.set(nc, c);
      }
    }
    const specialLabels = [
      'Rehberlik ve Yönlendirme', 'Proje Tasarımı ve Uygulamaları', 'Satranç',
      'Zekâ Oyunları', 'Adabı Muaşeret', 'Görgü Kuralları ve Nezaket',
      'Okul Temelli Sosyal Sorumluluk Çalışmaları', 'Drama', 'Türk İslam Sanatları',
      'Oyun ve Oyun Etkinlikleri', 'Geleneksel Sanatlar', 'Şehrimiz',
      'Sağlık Bilgisi ve Trafik Kültürü', 'Halk Oyunları', 'Fütüvvet', 'Ahilik Kültürü'
    ];
    for (const c of specialLabels) {
      const nc = ttkbNorm(c);
      if (nc && !seen.has(nc)) seen.set(nc, c);
    }
    return [...seen.values()].sort((a, b) => a.localeCompare(b, 'tr'));
  }

  /**
   * Belirli bir dersi okulunuzdaki hangi öğretmenlerin okutabileceğini
   * (Ana branş / TTKB 9 Sayılı Karar aylık karşılığı / Elle tanımlı / TTKB sertifikalı / Diğer)
   * gruplayarak döndürür.
   */
  function ttkbTeachersForCourse(S, courseName, subjKey, defaultBranch) {
    const teachers = (S && Array.isArray(S.teachers)) ? S.teachers : [];
    const subjs = (S && S.subjects) || {};
    const defBr = defaultBranch || (subjKey && subjs[subjKey] ? subjs[subjKey][2] : '');
    const cInfo = ttkbEligibleAreasForCourse(courseName);
    const primary = [];
    const ttkb = [];
    const extra = [];
    const cert = [];
    const other = [];
    const isRehb = defBr === (EP.REHB || 'Sınıf rehber öğretmeni');

    for (const t of teachers) {
      if (isRehb || (defBr && t.branch === defBr)) {
        primary.push({ teacher: t, reason: isRehb ? 'Rehberlik (tüm öğretmenler)' : 'Ana branşı (' + t.branch + ')' });
        continue;
      }
      const chk = ttkbCheckCourse(t.branch, courseName, defBr);
      if (chk && chk.eligible && (chk.kind === 'ttkb' || chk.kind === 'direct')) {
        ttkb.push({ teacher: t, areaNo: chk.areaNo, areaName: chk.areaName, matchedCourse: chk.matchedCourse, reason: chk.reason, note: chk.note || '' });
        continue;
      }
      if (subjKey && Array.isArray(t.extra) && t.extra.includes(subjKey)) {
        extra.push({ teacher: t, reason: 'Öğretmen profilinde branş dışı olarak tanımlı' });
        continue;
      }
      if (chk && chk.eligible && (chk.kind === 'all_cert' || chk.kind === 'all_any')) {
        cert.push({ teacher: t, kind: chk.kind, reason: chk.reason, note: chk.note || '' });
        continue;
      }
      other.push({ teacher: t, reason: chk ? chk.reason : '' });
    }
    return {
      courseName,
      subjKey: subjKey || '',
      defaultBranch: defBr,
      areas: cInfo.areas,
      special: cInfo.special,
      primary,
      ttkb,
      extra,
      cert,
      other
    };
  }

  Object.assign(EP, {
    TTKB_META,
    TTKB_AREAS,
    TTKB_SPECIAL_COURSES,
    ttkbNorm,
    ttkbAreasForBranch,
    ttkbCoursesForBranch,
    ttkbEligibleAreasForCourse,
    ttkbCheckCourse,
    ttkbAllCourses,
    ttkbTeachersForCourse
  });
})(typeof window !== 'undefined' ? window : globalThis);
