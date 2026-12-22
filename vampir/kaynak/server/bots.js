// Bot personalities: names and chat lines. {t} target, {d} dead player, {a} accuser.
// Names never take a suffix, so vowel harmony can never go wrong.
// Every byte ships inline, so lists are packed: "|" separates items, "^" is the dotless i, "$" is s-cedilla, "~" is soft g
// (esbuild would escape those very common letters as six bytes each).
const L = t => t.replaceAll("^", "\u0131").replaceAll("$", "\u015f").replaceAll("~", "\u011f").split("|");

export const NAMES = L("Bakkal Cemal|Hatice Teyze|Muhtar R^za|Çayc^ Hüsnü|Kasap Osman|Zehra Abla|Berber Şaban|F^r^nc^ Naci|Terzi Müjgan|Çoban Ali|Ebe Güllü|Nalbant Nuri|Postac^ Vedat|Şerife Bac^|Rüstem A~a|Kahveci Sabri|Nilay Hoca");

export const LINES = {
  hello: L("Selamün aleyküm millet!|Ben geldim, çay^ koyun.|Herkese iyi ak$amlar!|Sar^msa~^m^ yan^mda getirdim, haberiniz olsun."),
  death: L("{d} daha dün benden borç istemi$ti... Yaz^k oldu.|Eyvah, {d} gitmi$! Kim yapt^ bunu?|{d} iyi insand^ ya, bunu hak etmedi.|Gece bir ses duydum ama kedi sand^m, kusura bakma {d}.|{d} için helvay^ kim yap^yor?|S^ra bana gelmeden bulal^m $u vampiri!"),
  nodeath: L("Oh be, bu gece herkes sa~!|Kimse ölmemi$! Vampir diyete mi girdi?|Bu gece ucuz atlatt^k arkada$lar.|Herkes burada m^? Bir sayal^m bakal^m."),
  acc: L("{t} bugün fazla sessiz, dikkatinizi çekerim.|Benim gözüm {t} üstünde.|{t}, dün gece neredeydin sen?|Bence vampir {t}. İçime do~du.|{t} sar^msakl^ yo~urdu geri çevirdi, gözümle gördüm!|Kimse kusura bakmas^n ama {t} çok $üpheli.|{t}, aynaya bir geçsene, bir $eye bakaca~^m.|{t} bana hiç güven vermiyor.|{t}, di$lerini bir göster bakay^m.|Oyumu $imdiden söyleyeyim: {t}."),
  agree: L("Aynen, {t} bana da garip geldi.|Ben de {t} diyecektim, a~z^mdan ald^n^z.|Ate$ olmayan yerden duman ç^kmaz, {t}."),
  def: L("Ben mi? Ben ak$am dokuzda uyuyan insan^m!|{a}, as^l sen kendini anlat.|Vallahi köylüyüm, tarlam bile var.|Benim kans^zl^~^m var, ne vampiri?|{a} beni niye bu kadar çabuk suçlad^ acaba?|Beni asarsan^z yar^n yine biri ölür, görürsünüz.|Di$lerim takma benim, kimi ^s^ray^m?|Tamam solgunum, ama güne$ kremi sürüyorum."),
  claim: L("Ben kahinim! {t} vampir, gözümle gördüm!|Saklamayaca~^m art^k: kahin benim ve {t} vampir.|Kristal küre yalan söylemez: {t} vampir. Kahin benim."),
  clear: L("{t} temiz, bana güvenin. Nereden bildi~imi sormay^n.|{t} vampir de~il, eminim. Ba$kas^na bakal^m.|{t} için kefilim, masum."),
  counter: L("Yalan! As^l {a} vampir, beni harcamaya çal^$^yor!|{a} kahin falan de~il, uyduruyor!|Sahte kahine inanmay^n! Vampir olan {a}."),
  trust: L("{a} kahinim dediyse vard^r bir bildi~i.|Kahin konu$tu, oy belli: {t}."),
  chat: L("Şu i$i çabuk bitirelim, ocakta yeme~im var.|Bu köyün suyu mu bozuldu, ne oldu bize?|Sessiz duranlar^ not ediyorum.|Ben kimseye güvenmiyorum, kendime bile.|Muhabbet güzel de vampir hâlâ aram^zda.|Biri çay koysa da öyle konu$sak.|Kahin varsa bir i$aret versin art^k.|Doktor karde$im, bu gece bana da bir u~ra.|Kan^t^ olan konu$sun, olmayan çay içsin."),
  deli: L("Belki de vampir benimdir, kim bilir?|As^n beni, korkmuyorum!|Dün gece dolunaya kar$^ biraz uludum, sorun olur mu?"),
  vote: L("Oyum {t}, pi$man de~ilim.|{t}, kusura bakma, ki$isel de~il."),
  voteskip: L("Ben bu tur pas geçiyorum, emin de~ilim.|Günah^n^ alamam kimsenin, pas."),
  hang1: L("Biliyordum! {d} vampirmi$!|İ$te bu! Köy kazan^yor!|{d}, bir de bizimle çay içiyordun, pes!"),
  hang0: L("Eyvah, {d} masummu$... Ne yapt^k biz?|Ben demi$tim yanl^$ yap^yoruz diye!|Vampir $imdi k^s k^s gülüyordur."),
  hangno: L("Karars^z köy, mutlu vampir.|Kimseyi seçemedik, hadi bakal^m geceye...|Bu gece kap^y^ iki kere kilitleyin."),
  night: L("Bu gece {t} olsun bence.|{t} çok konu$uyor, sustural^m.|Karn^m aç, {t} nas^l olur?|{t} tehlikeli, önce onu halledelim.|Oyum {t}, uyar m^ size?"),
  nightok: L("Tamam, {t} uygundur.|Anla$t^k: {t}.|Aynen, {t}. Sessiz olal^m."),
  dead: L("Buras^ da serinmi$.|Kim vampir ya, meraktan ikinci kez ölece~im.|Hayalet olmak fena de~ilmi$, fatura yok."),
  reply: L("Do~ru diyorsun.|Bilmiyorum ki, kafam kar^$t^.|Ben de tam onu dü$ünüyordum.|Hmm, bu laf^ bir kenara yazd^m.|Bana m^ dedin? Çay^m^ içiyordum."),
  win: L("Kazand^k! Çaylar benden!|Güzel oyundu, elinize sa~l^k!"),
  lose: L("Olmad^ be... Rövan$ isterim!|Bir daha oynayal^m, bu say^lmaz!"),
};
