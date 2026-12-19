// Touch My Heart — открытки за огоньки, минт NFT и подарок Telegram (клиент). Отдельный файл, чтобы почти не трогать index.html:
// общие функции и состояние приложения берёт через мостик window.TMH_APP (одна вставка в index.html перед запуском).
(() => {
  const A = window.TMH_APP;
  if (!A) return;
  const { api, el, $, nm, toast, haptic, loadTC, needTCScript, openPremium, confirmBox, LANG } = A;
  let tc = null;
  const KEYS = ['title', 'sub', 'open', 'card', 'run', 'todayYes', 'todayNo', 'needPrem', 'premBtn', 'noPair', 'wallet', 'unlink', 'mint', 'mintCrown', 'soon', 'minted', 'pending', 'check',
    'giftBtn', 'giftNeed', 'giftSoon', 'giftOnce', 'giftWon', 'giftWait', 'spark', 'newCard', 'rules', 'paySent', 'back', 'close', 'eProof', 'eLow', 'eSet', 'eErr', 'eRate', 'welcome'];
  const TX = {
    ru: ['Открытки Touch My Heart', 'Один огонёк в день. Десять огоньков — открытка-сюрприз. Огоньки не сгорают.', 'Мои открытки', 'Открытка № {n}', '{n} из 10 огоньков', 'Сегодняшний огонёк засчитан', 'Сегодня огонька ещё нет: коснитесь одной точки вдвоём', 'Открытки и NFT — только для пар с Премиумом', 'Подключить Премиум', 'Сначала добавьте любимого человека', 'Подключить кошелёк', 'Отключить', 'Заминтить за {n} Грам', 'Заминтить за {n} CROWN', 'Минт скоро', 'NFT заминчена', 'Оплата получена, идёт минт', 'Минт проверяется, напишем', 'Подарок Telegram', 'Для подарка нужны все 12 NFT на кошельках пары. Сейчас: {n} из 12', 'Подарки скоро', 'Один набор из 12 NFT даёт подарок один раз. Какой выпадет, решает случай, дорогой не гарантирован.', 'Вам выпал подарок', 'Подарок скоро придёт в Telegram', 'Огонёк засчитан: {n} из 10', 'Открытка № {n} ваша!', 'Огоньки не сгорают: дни можно пропускать, десять огоньков всё равно дадут открытку. Готовую открытку можно заминтить в любой момент. Есть NFT № N на кошельке — сразу собирается следующая. Минт от 0.1 до 1.2 Грам или CROWN по курсу. Скоро свой мультичейновый NFT-магазин сообщества.', 'Оплата отправлена, ждём сеть', 'Назад', 'Закрыть', 'Не удалось проверить кошелёк', 'На кошельке не хватает CROWN', 'Все 12 NFT пока не собраны', 'Не получилось, попробуйте ещё раз', 'Курс CROWN сейчас недоступен', 'Открытка «Премиум-пара»'],
    uk: ['Листівки Touch My Heart', 'Один вогник на день. Десять вогників — листівка-сюрприз. Вогники не згорають.', 'Мої листівки', 'Листівка № {n}', '{n} з 10 вогників', 'Сьогоднішній вогник зараховано', 'Сьогодні вогника ще немає: торкніться однієї точки удвох', 'Листівки та NFT — лише для пар із Преміумом', 'Підключити Преміум', 'Спершу додайте кохану людину', 'Підключити гаманець', 'Відключити', 'Викарбувати за {n} Грам', 'Викарбувати за {n} CROWN', 'Мінт скоро', 'NFT викарбувано', 'Оплату отримано, триває мінт', 'Мінт перевіряється, напишемо', 'Подарунок Telegram', 'Для подарунка потрібні всі 12 NFT на гаманцях пари. Зараз: {n} з 12', 'Подарунки скоро', 'Один набір із 12 NFT дає подарунок один раз. Який випаде, вирішує випадок, дорогий не гарантовано.', 'Вам випав подарунок', 'Подарунок скоро прийде в Telegram', 'Вогник зараховано: {n} з 10', 'Листівка № {n} ваша!', 'Вогники не згорають: дні можна пропускати, десять вогників усе одно дадуть листівку. Готову листівку можна викарбувати будь-коли. Є NFT № N на гаманці — одразу збирається наступна. Мінт від 0.1 до 1.2 Грам або CROWN за курсом. Скоро власний мультичейновий NFT-магазин спільноти.', 'Оплату надіслано, чекаємо мережу', 'Назад', 'Закрити', 'Не вдалося перевірити гаманець', 'На гаманці бракує CROWN', 'Усі 12 NFT ще не зібрані', 'Не вийшло, спробуйте ще раз', 'Курс CROWN зараз недоступний', 'Листівка «Преміум-пара»'],
    en: ['Touch My Heart cards', 'One spark a day. Ten sparks — a surprise card. Sparks never burn away.', 'My cards', 'Card #{n}', '{n} of 10 sparks', 'Today’s spark is counted', 'No spark yet today: touch the same spot together', 'Cards and NFTs are for Premium couples only', 'Get Premium', 'Add your loved one first', 'Connect wallet', 'Disconnect', 'Mint for {n} Gram', 'Mint for {n} CROWN', 'Minting soon', 'NFT minted', 'Payment received, minting', 'Mint is being checked, we will write', 'Telegram gift', 'The gift needs all 12 NFTs in the couple’s wallets. Now: {n} of 12', 'Gifts coming soon', 'One set of 12 NFTs opens a gift once. It is random, an expensive one is not guaranteed.', 'You got a gift', 'The gift will arrive in Telegram soon', 'Spark counted: {n} of 10', 'Card #{n} is yours!', 'Sparks never burn away: skip days as you like, ten sparks still make a card. A finished card can be minted any time. NFT #N in your wallet starts the next one right away. Minting costs 0.1 to 1.2 Gram, or CROWN at the rate. Our own multichain community NFT marketplace is coming soon.', 'Payment sent, waiting for the network', 'Back', 'Close', 'Could not verify the wallet', 'Not enough CROWN in the wallet', 'All 12 NFTs are not collected yet', 'Something went wrong, try again', 'CROWN rate is unavailable now', 'Premium couple card'],
    es: ['Postales Touch My Heart', 'Una chispa al día. Diez chispas: una postal sorpresa. Las chispas no se apagan.', 'Mis postales', 'Postal n.º {n}', '{n} de 10 chispas', 'La chispa de hoy ya cuenta', 'Hoy aún no hay chispa: tocad el mismo punto a la vez', 'Las postales y NFT son solo para parejas con Premium', 'Activar Premium', 'Primero añade a tu persona amada', 'Conectar cartera', 'Desconectar', 'Acuñar por {n} Gram', 'Acuñar por {n} CROWN', 'Acuñación pronto', 'NFT acuñada', 'Pago recibido, acuñando', 'Estamos revisando la acuñación, os escribiremos', 'Regalo de Telegram', 'Para el regalo hacen falta las 12 NFT en las carteras de la pareja. Ahora: {n} de 12', 'Regalos pronto', 'Un juego de 12 NFT da un regalo una sola vez. Es aleatorio; uno caro no está garantizado.', 'Te ha tocado un regalo', 'El regalo llegará pronto a Telegram', 'Chispa contada: {n} de 10', '¡La postal n.º {n} es vuestra!', 'Las chispas no se apagan: podéis saltaros algunos días, diez chispas dan igualmente la postal. Una postal terminada se puede acuñar cuando queráis. Con la NFT n.º N en la cartera empieza ya la siguiente. Acuñar cuesta de 0.1 a 1.2 Gram o CROWN al cambio. Pronto, nuestro mercado NFT multicadena de la comunidad.', 'Pago enviado, esperando a la red', 'Atrás', 'Cerrar', 'No se pudo verificar la cartera', 'No hay suficiente CROWN en la cartera', 'Aún no están las 12 NFT', 'Algo salió mal, inténtalo de nuevo', 'El cambio de CROWN no está disponible', 'Postal «Pareja Premium»'],
    pt: ['Cartões Touch My Heart', 'Uma faísca por dia. Dez faíscas: um cartão surpresa. As faíscas não se apagam.', 'Meus cartões', 'Cartão n.º {n}', '{n} de 10 faíscas', 'A faísca de hoje foi contada', 'Hoje ainda não há faísca: toquem juntos no mesmo ponto', 'Cartões e NFTs são só para casais Premium', 'Ativar Premium', 'Primeiro adicione quem você ama', 'Conectar carteira', 'Desconectar', 'Cunhar por {n} Gram', 'Cunhar por {n} CROWN', 'Cunhagem em breve', 'NFT cunhado', 'Pagamento recebido, cunhando', 'A cunhagem está em verificação, avisaremos', 'Presente do Telegram', 'Para o presente são precisos os 12 NFTs nas carteiras do casal. Agora: {n} de 12', 'Presentes em breve', 'Um conjunto de 12 NFTs dá um presente uma única vez. É sorteio; um presente caro não é garantido.', 'Você ganhou um presente', 'O presente chegará em breve no Telegram', 'Faísca contada: {n} de 10', 'O cartão n.º {n} é de vocês!', 'As faíscas não se apagam: podem pular dias, dez faíscas dão o cartão do mesmo jeito. Um cartão pronto pode ser cunhado quando quiserem. Com o NFT n.º N na carteira, o próximo começa na hora. Cunhar custa de 0.1 a 1.2 Gram ou CROWN pela cotação. Em breve, nosso mercado NFT multichain da comunidade.', 'Pagamento enviado, aguardando a rede', 'Voltar', 'Fechar', 'Não foi possível verificar a carteira', 'CROWN insuficiente na carteira', 'Os 12 NFTs ainda não estão completos', 'Algo deu errado, tente de novo', 'Cotação do CROWN indisponível agora', 'Cartão «Casal Premium»'],
    de: ['Touch-My-Heart-Karten', 'Ein Funke pro Tag. Zehn Funken: eine Überraschungskarte. Funken verlöschen nicht.', 'Meine Karten', 'Karte {n}', '{n} von 10 Funken', 'Der heutige Funke zählt', 'Heute noch kein Funke: berührt gemeinsam dieselbe Stelle', 'Karten und NFTs gibt es nur für Premium-Paare', 'Premium holen', 'Füge zuerst deinen Lieblingsmenschen hinzu', 'Wallet verbinden', 'Trennen', 'Für {n} Gram prägen', 'Für {n} CROWN prägen', 'Prägen bald', 'NFT geprägt', 'Zahlung erhalten, wird geprägt', 'Prägung wird geprüft, wir melden uns', 'Telegram-Geschenk', 'Für das Geschenk braucht es alle 12 NFTs in den Wallets des Paares. Jetzt: {n} von 12', 'Geschenke bald', 'Ein Satz aus 12 NFTs öffnet nur einmal ein Geschenk. Es ist Zufall, ein teures ist nicht garantiert.', 'Du hast ein Geschenk gewonnen', 'Das Geschenk kommt bald in Telegram', 'Funke gezählt: {n} von 10', 'Karte {n} gehört euch!', 'Funken verlöschen nicht: Ihr könnt Tage auslassen, zehn Funken ergeben trotzdem eine Karte. Eine fertige Karte kann jederzeit geprägt werden. Liegt NFT N im Wallet, beginnt sofort die nächste. Prägen kostet 0.1 bis 1.2 Gram oder CROWN zum Kurs. Bald kommt unser eigener Multichain-NFT-Marktplatz der Community.', 'Zahlung gesendet, wir warten aufs Netz', 'Zurück', 'Schließen', 'Wallet konnte nicht geprüft werden', 'Nicht genug CROWN im Wallet', 'Noch nicht alle 12 NFTs beisammen', 'Etwas ging schief, versuch es noch einmal', 'CROWN-Kurs gerade nicht verfügbar', 'Karte „Premium-Paar“'],
    tr: ['Touch My Heart kartları', 'Günde bir kıvılcım. On kıvılcım: sürpriz kart. Kıvılcımlar sönmez.', 'Kartlarım', '{n}. kart', '10 kıvılcımdan {n} tanesi', 'Bugünkü kıvılcım sayıldı', 'Bugün henüz kıvılcım yok: aynı noktaya birlikte dokunun', 'Kartlar ve NFT’ler yalnızca Premium çiftler için', 'Premium al', 'Önce sevdiğin kişiyi ekle', 'Cüzdan bağla', 'Bağlantıyı kes', '{n} Gram ile bas', '{n} CROWN ile bas', 'Basım yakında', 'NFT basıldı', 'Ödeme alındı, basılıyor', 'Basım kontrol ediliyor, yazacağız', 'Telegram hediyesi', 'Hediye için çiftin cüzdanlarında 12 NFT’nin hepsi gerekli. Şimdi: 12’de {n}', 'Hediyeler yakında', '12 NFT’lik bir set yalnızca bir kez hediye açar. Rastgeledir, pahalı hediye garanti değil.', 'Sana bir hediye çıktı', 'Hediye yakında Telegram’a gelecek', 'Kıvılcım sayıldı: 10’da {n}', '{n}. kart sizin!', 'Kıvılcımlar sönmez: günleri atlayabilirsiniz, on kıvılcım yine kart verir. Biten kart istediğiniz zaman basılabilir. Cüzdanda N. NFT varsa sıradaki hemen başlar. Basım 0.1 ile 1.2 Gram arası ya da kurdan CROWN. Yakında topluluğumuzun çok zincirli NFT pazarı.', 'Ödeme gönderildi, ağ bekleniyor', 'Geri', 'Kapat', 'Cüzdan doğrulanamadı', 'Cüzdanda yeterli CROWN yok', '12 NFT henüz tamamlanmadı', 'Bir şeyler ters gitti, tekrar dene', 'CROWN kuru şu an alınamıyor', 'Premium çift kartı'],
    ar: ['بطاقات Touch My Heart', 'شرارة واحدة في اليوم. عشر شرارات: بطاقة مفاجأة. الشرارات لا تنطفئ.', 'بطاقاتي', 'البطاقة رقم {n}', '{n} من 10 شرارات', 'احتُسبت شرارة اليوم', 'لا شرارة اليوم بعد: المسا النقطة نفسها معًا', 'البطاقات وNFT لأزواج Premium فقط', 'تفعيل Premium', 'أضف من تحب أولًا', 'ربط المحفظة', 'فصل', 'سكّ مقابل {n} Gram', 'سكّ مقابل {n} CROWN', 'السكّ قريبًا', 'تم سك NFT', 'وصل الدفع، جارٍ السك', 'السك قيد المراجعة، سنراسلكما', 'هدية تيليجرام', 'تحتاج الهدية إلى 12 NFT كلها في محفظتي الزوجين. الآن: {n} من 12', 'الهدايا قريبًا', 'مجموعة الـ12 NFT تفتح هدية مرة واحدة. الهدية عشوائية ولا ضمان لهدية غالية.', 'حصلت على هدية', 'ستصل الهدية قريبًا في تيليجرام', 'احتُسبت الشرارة: {n} من 10', 'البطاقة رقم {n} لكما!', 'الشرارات لا تنطفئ: يمكنكما تخطي الأيام، والعشر شرارات تمنحكما البطاقة على أي حال. يمكن سك البطاقة المكتملة في أي وقت. وجود NFT رقم N في المحفظة يبدأ التالية فورًا. سعر السك من 0.1 إلى 1.2 Gram أو CROWN حسب السعر. قريبًا سوق NFT متعدد السلاسل لمجتمعنا.', 'أُرسل الدفع، ننتظر الشبكة', 'رجوع', 'إغلاق', 'تعذر التحقق من المحفظة', 'لا يوجد CROWN كافٍ في المحفظة', 'لم تكتمل الـ12 NFT بعد', 'حدث خطأ، حاول مرة أخرى', 'سعر CROWN غير متاح الآن', 'بطاقة «زوجان Premium»'],
    zh: ['Touch My Heart 卡片', '每天一颗火花。集满十颗火花，得到一张惊喜卡片。火花不会消失。', '我的卡片', '第 {n} 张卡片', '{n}/10 颗火花', '今天的火花已记录', '今天还没有火花：两人一起触摸同一个点', '卡片和 NFT 仅限 Premium 情侣', '开通 Premium', '请先添加你爱的人', '连接钱包', '断开', '用 {n} Gram 铸造', '用 {n} CROWN 铸造', '即将开放铸造', 'NFT 已铸造', '已收到付款，正在铸造', '铸造核对中，我们会通知你', 'Telegram 礼物', '领取礼物需要两人钱包里集齐 12 个 NFT。现在：{n}/12', '礼物即将开放', '一套 12 个 NFT 只能开一次礼物。随机发放，不保证开出贵重礼物。', '你抽中了礼物', '礼物很快会在 Telegram 送达', '火花已记录：{n}/10', '第 {n} 张卡片是你们的了！', '火花不会消失：可以跳过一些天，集满十颗火花就有卡片。完成的卡片随时可以铸造。钱包里有第 N 号 NFT，就直接开始下一张。铸造价 0.1 到 1.2 Gram，或按汇率支付 CROWN。社区自己的多链 NFT 市场即将上线。', '付款已发送，等待网络确认', '返回', '关闭', '钱包验证失败', '钱包里的 CROWN 不够', '12 个 NFT 还没集齐', '出错了，请再试一次', '暂时无法获取 CROWN 汇率', 'Premium 情侣卡'],
    ja: ['Touch My Heart カード', '1日1つの火花。火花を10個集めるとサプライズカード。火花は消えません。', 'マイカード', 'カード {n}番', '火花 {n}/10', '今日の火花はカウント済み', '今日はまだ火花がありません。同じ場所に二人で触れてください', 'カードとNFTはPremiumカップル限定です', 'Premiumを始める', 'まず大切な人を追加してください', 'ウォレットを接続', '解除', '{n} Gramでミント', '{n} CROWNでミント', 'ミントは近日公開', 'NFTミント済み', '支払いを確認、ミント中', 'ミントを確認中です。お知らせします', 'Telegramギフト', 'ギフトには二人のウォレットに12個すべてのNFTが必要です。現在：{n}/12', 'ギフトは近日公開', '12個のNFT一式で開けるギフトは1回だけ。中身はランダムで、高価なものは保証されません。', 'ギフトが当たりました', 'ギフトはまもなくTelegramに届きます', '火花をカウント：{n}/10', 'カード{n}番はお二人のものです！', '火花は消えません。日を飛ばしても、10個集まればカードがもらえます。完成したカードはいつでもミントできます。ウォレットにN番のNFTがあれば次がすぐ始まります。ミントは0.1〜1.2 Gram、またはレート換算のCROWN。コミュニティ独自のマルチチェーンNFTマーケットも近日公開。', '支払いを送信しました。ネットワークを待っています', '戻る', '閉じる', 'ウォレットを確認できませんでした', 'ウォレットのCROWNが足りません', '12個のNFTはまだ揃っていません', 'うまくいきませんでした。もう一度お試しください', '現在CROWNのレートを取得できません', 'Premiumカップルカード'],
    ko: ['Touch My Heart 카드', '하루에 불꽃 하나. 불꽃 10개를 모으면 깜짝 카드. 불꽃은 사라지지 않아요.', '내 카드', '카드 {n}번', '불꽃 {n}/10개', '오늘의 불꽃이 인정됐어요', '오늘은 아직 불꽃이 없어요: 같은 곳을 함께 터치하세요', '카드와 NFT는 Premium 커플 전용입니다', 'Premium 시작', '먼저 사랑하는 사람을 추가하세요', '지갑 연결', '연결 해제', '{n} Gram에 민팅', '{n} CROWN에 민팅', '민팅 곧 오픈', 'NFT 민팅 완료', '결제 확인, 민팅 중', '민팅을 확인 중입니다. 알려드릴게요', 'Telegram 선물', '선물은 두 사람 지갑에 NFT 12개가 모두 있어야 합니다. 현재: {n}/12', '선물 곧 오픈', 'NFT 12개 한 세트는 선물을 한 번만 열 수 있습니다. 무작위이며 비싼 선물은 보장되지 않습니다.', '선물이 나왔어요', '선물은 곧 Telegram으로 도착합니다', '불꽃 인정: {n}/10', '카드 {n}번은 두 분의 것입니다!', '불꽃은 사라지지 않아요. 날을 건너뛰어도 10개를 모으면 카드가 나와요. 완성한 카드는 언제든 민팅할 수 있어요. 지갑에 N번 NFT가 있으면 바로 다음 카드가 시작됩니다. 민팅은 0.1~1.2 Gram 또는 환율에 따른 CROWN. 커뮤니티 멀티체인 NFT 마켓이 곧 열립니다.', '결제를 보냈어요. 네트워크 확인 중', '뒤로', '닫기', '지갑을 확인할 수 없습니다', '지갑에 CROWN이 부족합니다', '아직 NFT 12개가 모이지 않았습니다', '문제가 생겼어요. 다시 시도하세요', '지금은 CROWN 환율을 알 수 없습니다', 'Premium 커플 카드'],
    hi: ['Touch My Heart कार्ड', 'रोज़ एक चिंगारी। दस चिंगारियाँ: सरप्राइज़ कार्ड। चिंगारियाँ बुझती नहीं।', 'मेरे कार्ड', 'कार्ड {n}', '10 में से {n} चिंगारियाँ', 'आज की चिंगारी गिन ली गई', 'आज अभी चिंगारी नहीं: साथ में एक ही जगह छुएँ', 'कार्ड और NFT सिर्फ़ Premium जोड़ों के लिए', 'Premium लें', 'पहले अपने प्रिय को जोड़ें', 'वॉलेट जोड़ें', 'हटाएँ', '{n} Gram में मिंट करें', '{n} CROWN में मिंट करें', 'मिंट जल्द', 'NFT मिंट हो चुका', 'भुगतान मिला, मिंट हो रहा है', 'मिंट की जाँच हो रही है, हम बताएँगे', 'Telegram उपहार', 'उपहार के लिए जोड़े के वॉलेट में सभी 12 NFT चाहिए। अभी: 12 में से {n}', 'उपहार जल्द', '12 NFT का एक सेट सिर्फ़ एक बार उपहार खोलता है। उपहार यादृच्छिक है, महँगा उपहार पक्का नहीं।', 'आपको उपहार मिला', 'उपहार जल्द Telegram पर पहुँचेगा', 'चिंगारी गिनी गई: 10 में से {n}', 'कार्ड {n} आपका है!', 'चिंगारियाँ बुझती नहीं: दिन छूटें तो भी दस चिंगारियाँ जमा होती रहती हैं और कार्ड मिलता है। पूरा कार्ड कभी भी मिंट हो सकता है। वॉलेट में NFT N हो तो अगला तुरंत शुरू। मिंट 0.1 से 1.2 Gram या दर के अनुसार CROWN में। जल्द हमारा अपना मल्टीचेन कम्युनिटी NFT बाज़ार।', 'भुगतान भेजा गया, नेटवर्क का इंतज़ार', 'वापस', 'बंद करें', 'वॉलेट की जाँच नहीं हो सकी', 'वॉलेट में पर्याप्त CROWN नहीं', 'अभी सभी 12 NFT इकट्ठे नहीं हुए', 'कुछ गड़बड़ हुई, फिर कोशिश करें', 'CROWN दर अभी उपलब्ध नहीं', 'Premium जोड़ा कार्ड'],
    id: ['Kartu Touch My Heart', 'Satu percikan sehari. Sepuluh percikan: kartu kejutan. Percikan tidak padam.', 'Kartu saya', 'Kartu {n}', '{n} dari 10 percikan', 'Percikan hari ini sudah dihitung', 'Hari ini belum ada percikan: sentuh titik yang sama berdua', 'Kartu dan NFT hanya untuk pasangan Premium', 'Ambil Premium', 'Tambahkan dulu orang tersayang', 'Hubungkan dompet', 'Putuskan', 'Cetak seharga {n} Gram', 'Cetak seharga {n} CROWN', 'Pencetakan segera', 'NFT sudah dicetak', 'Pembayaran diterima, sedang mencetak', 'Pencetakan sedang dicek, kami akan kabari', 'Hadiah Telegram', 'Hadiah butuh 12 NFT lengkap di dompet pasangan. Sekarang: {n} dari 12', 'Hadiah segera', 'Satu set 12 NFT membuka hadiah satu kali. Hadiahnya acak, yang mahal tidak dijamin.', 'Kamu dapat hadiah', 'Hadiah segera tiba di Telegram', 'Percikan dihitung: {n} dari 10', 'Kartu {n} milik kalian!', 'Percikan tidak padam: boleh melewati hari, sepuluh percikan tetap memberi kartu. Kartu yang selesai bisa dicetak kapan saja. Punya NFT nomor N di dompet, kartu berikutnya langsung mulai. Biaya cetak 0.1 sampai 1.2 Gram atau CROWN sesuai kurs. Segera hadir pasar NFT multichain komunitas kita.', 'Pembayaran dikirim, menunggu jaringan', 'Kembali', 'Tutup', 'Dompet tidak bisa diverifikasi', 'CROWN di dompet tidak cukup', '12 NFT belum lengkap', 'Ada yang salah, coba lagi', 'Kurs CROWN sedang tidak tersedia', 'Kartu pasangan Premium'],
    vi: ['Thiệp Touch My Heart', 'Mỗi ngày một tia lửa. Mười tia lửa: một tấm thiệp bất ngờ. Tia lửa không tắt.', 'Thiệp của tôi', 'Thiệp số {n}', '{n} trên 10 tia lửa', 'Tia lửa hôm nay đã được tính', 'Hôm nay chưa có tia lửa: cùng chạm vào một điểm', 'Thiệp và NFT chỉ dành cho cặp đôi Premium', 'Mua Premium', 'Hãy thêm người thương trước', 'Kết nối ví', 'Ngắt kết nối', 'Đúc với {n} Gram', 'Đúc với {n} CROWN', 'Sắp mở đúc', 'NFT đã đúc', 'Đã nhận thanh toán, đang đúc', 'Đang kiểm tra việc đúc, chúng tôi sẽ nhắn', 'Quà Telegram', 'Để nhận quà cần đủ 12 NFT trong ví của hai người. Hiện có: {n}/12', 'Quà sắp mở', 'Một bộ 12 NFT chỉ mở quà một lần. Quà ngẫu nhiên, không đảm bảo quà đắt tiền.', 'Bạn nhận được quà', 'Quà sẽ sớm đến trên Telegram', 'Đã tính tia lửa: {n}/10', 'Thiệp số {n} là của hai bạn!', 'Tia lửa không tắt: có thể bỏ lỡ vài ngày, đủ mười tia lửa vẫn có thiệp. Thiệp đã xong có thể đúc bất cứ lúc nào. Có NFT số N trong ví thì thiệp tiếp theo bắt đầu ngay. Phí đúc từ 0.1 đến 1.2 Gram hoặc CROWN theo tỷ giá. Sắp có chợ NFT đa chuỗi của cộng đồng.', 'Đã gửi thanh toán, chờ mạng xác nhận', 'Quay lại', 'Đóng', 'Không xác minh được ví', 'Ví không đủ CROWN', 'Chưa đủ 12 NFT', 'Có lỗi, hãy thử lại', 'Hiện chưa lấy được tỷ giá CROWN', 'Thiệp cặp đôi Premium'],
  };
  const dict = TX[LANG] || TX.en;
  const T = (k, n) => dict[KEYS.indexOf(k)].replace('{n}', n);
  const ERR = { bad_proof: 'eProof', need_wallet: 'eProof', low_crown: 'eLow', no_set: 'eSet', mint_off: 'soon', gift_off: 'giftSoon', no_rate: 'eRate', minted: 'minted' };
  const errText = (e) => T(ERR[e] || 'eErr');

  const css = document.createElement('style');
  css.textContent = `
  .nftDots{display:flex;gap:6px;margin:10px 0 6px}.nftDots i{flex:1;height:8px;border-radius:6px;background:rgba(255,255,255,.14)}.nftDots i.on{background:linear-gradient(90deg,#d39a82,#ecbfa8);box-shadow:0 0 8px rgba(240,160,125,.5)}
  .nftGrid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}
  .nftTile{position:relative;aspect-ratio:3/4;border-radius:10px;overflow:hidden;border:1.5px solid rgba(211,154,130,.35);background:linear-gradient(180deg,#43202f,#22101a);color:#ecbfa8;font-family:var(--serif);padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}
  .nftTile b{font-size:22px;font-weight:400}.nftTile small{font-size:11px;opacity:.75}.nftTile img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
  .nftTile.has{border-color:#ecbfa8}.nftTile.cur{box-shadow:0 0 12px rgba(240,160,125,.55)}
  .nftTile .tag{position:absolute;right:3px;bottom:3px;background:rgba(20,8,14,.85);border-radius:8px;font-size:10px;padding:1px 5px;z-index:1}
  .nftBig{display:block;width:100%;max-width:340px;margin:8px auto;border-radius:14px}
  .nftWon{text-align:center;font-family:var(--serif);color:var(--rg);font-size:22px;margin:12px 0 4px}.nftWon span{display:block;font-size:54px}
  .plans{grid-template-columns:repeat(2,1fr)}
  .nftPick{display:flex;gap:6px;overflow-x:auto;margin:4px 0 8px}`;
  document.head.append(css);

  let key = '', data = null, shown = 0, waitProof = false, subscribed = false, busy = false;
  const lovers = () => A.pairs().filter((p) => p.status === 'active' && !p.kid && !p.bot);
  const open = () => !$('sheetWrap').classList.contains('hidden') && A.mode() === 'nft';

  function homeCard() {
    let c = $('nftCard');
    if (!c) {
      c = el('div', 'card'); c.id = 'nftCard';
      c.append(el('h2', '', T('title')), el('div', 'muted', T('sub')));
      const b = el('button', 'btn', T('open')); b.style.cssText = 'margin-top:12px;width:100%'; b.onclick = () => openNft();
      c.append(b);
      $('premCard').before(c);
    }
  }
  async function openNft(k) {
    A.mode('nft'); shown = 0; data = null;
    key = k || (lovers().find((p) => p.premium) || lovers()[0] || {}).key || '';
    $('sheetWrap').classList.remove('hidden');
    render();
    await refresh();
  }
  async function refresh() {
    if (!key) return;
    const d = await api('nft/state', { key });
    if (d.error) return;
    data = d; if (open()) render();
  }

  function btn(text, cls, fn, off) {
    const b = el('button', 'btn' + (cls ? ' ' + cls : ''), text);
    b.disabled = !!off; if (fn) b.onclick = fn; return b;
  }
  function render() {
    if (!open()) return;
    const s = $('sheet'); s.innerHTML = '';
    s.append(el('div', 'grab'), el('h3', '', T('title')));
    const list = lovers();
    if (!list.length) { s.append(el('div', 'muted', T('noPair'))); return; }
    if (list.length > 1) {
      const row = el('div', 'nftPick');
      for (const p of list) row.append(btn(nm(p.partner), 'small' + (p.key === key ? '' : ' ghost'), () => { key = p.key; data = null; shown = 0; render(); refresh(); }));
      for (const b of row.children) b.style.cssText = 'width:auto;flex:none;margin:0';
      s.append(row);
    }
    if (!data) { s.append(el('div', 'muted', '…')); return; }
    if (shown === 'welcome') {
      const im = el('img', 'nftBig'); im.src = data.welcome; im.alt = T('welcome');
      s.append(el('div', '', T('welcome')), im, btn(T('back'), 'ghost', () => { shown = 0; render(); }));
      return;
    }
    if (shown) return renderOne(s, data.cards[shown - 1]);

    if (data.premium && data.target) {
      s.append(el('div', '', `${T('card', data.target)} · ${T('run', data.run)}`));
      const dots = el('div', 'nftDots');
      for (let i = 0; i < data.need; i++) dots.append(el('i', i < data.run ? 'on' : ''));
      s.append(dots, el('div', 'muted', T(data.today ? 'todayYes' : 'todayNo')));
    } else if (!data.premium) {
      s.append(el('div', 'muted', T('needPrem')), btn(T('premBtn'), '', () => openPremium(key)));
    }
    if (data.welcome) s.append(btn('💗 ' + T('welcome'), 'ghost', () => { shown = 'welcome'; render(); }));
    const grid = el('div', 'nftGrid');
    for (const c of data.cards) {
      const has = c.earned || c.held || c.minted;
      const t = el('button', 'nftTile' + (has ? ' has' : '') + (c.n === data.target ? ' cur' : ''));
      if (has) {
        const im = el('img'); im.src = c.img; im.alt = T('card', c.n); t.append(im);
        if (c.minted || c.held) t.append(el('span', 'tag', 'NFT'));
        t.onclick = () => { shown = c.n; render(); };
      } else t.append(el('b', '', '?'), el('small', '', '№ ' + c.n));
      grid.append(t);
    }
    s.append(grid);

    if (data.wallet) {
      s.append(el('div', 'muted', data.wallet.slice(0, 6) + '…' + data.wallet.slice(-6)));
      s.append(btn(T('unlink'), 'ghost small', async () => { if (tc && tc.connected) { try { await tc.disconnect(); } catch {} } const d = await api('nft/unlink', { key }); if (!d.error) { data = d; render(); } }));
    } else s.append(btn(T('wallet'), 'ghost', connect));

    if (data.gift) {
      const w = el('div', 'nftWon'); w.append(el('span', '', data.gift.emoji), document.createTextNode(data.gift.title));
      s.append(el('div', 'muted', T('giftWon')), w);
      if (data.gift.status !== 'sent') s.append(el('div', 'muted', T('giftWait')));
    }
    if (!data.giftOn) s.append(btn(T('giftSoon'), '', null, true));
    else s.append(btn('🎁 ' + T('giftBtn'), '', gift, !data.giftReady));
    s.append(el('div', 'muted', data.giftReady ? T('giftOnce') : T('giftNeed', data.onWallet) + '. ' + T('giftOnce')));
    const r = el('div', 'muted', T('rules')); r.style.cssText = 'margin-top:12px;font-size:13px';
    s.append(r, btn(T('close'), 'ghost', () => $('sheetWrap').classList.add('hidden')));
  }
  function renderOne(s, c) {
    s.append(el('div', '', T('card', c.n)));
    const im = el('img', 'nftBig'); im.src = c.img; im.alt = T('card', c.n); s.append(im);
    if (c.minted || c.held) s.append(el('div', 'muted', T('minted')));
    else if (c.pending) s.append(el('div', 'muted', T('pending')));
    else if (!data.mintOn) s.append(btn(T('soon'), '', null, true));
    else if (!data.wallet) s.append(btn(T('wallet'), '', connect));
    else {
      s.append(btn(T('mint', c.price), '', () => mint(c.n, 'ton')));
      if (c.crown) s.append(btn(T('mintCrown', c.crown), 'ghost', () => mint(c.n, 'crown')));
    }
    s.append(btn(T('back'), 'ghost', () => { shown = 0; render(); }));
  }

  function withTC(fn) {
    needTCScript(() => {
      tc = loadTC(); if (!tc) return toast(T('eErr'));
      if (!subscribed) { subscribed = true; tc.onStatusChange(onWallet); }
      fn();
    });
  }
  async function onWallet(w) {
    const pr = w && w.connectItems && w.connectItems.tonProof && w.connectItems.tonProof.proof;
    if (!waitProof || !pr) return;
    waitProof = false;
    const d = await api('nft/wallet', { key, address: w.account.address, proof: pr });
    if (d.error) return toast(errText(d.error));
    if (d.cards) data = d;
    haptic('medium'); if (open()) render();
  }
  function connect() {
    withTC(async () => {
      const d = await api('nft/proof');
      if (!d.payload) return toast(T('eErr'));
      if (tc.connected) { try { await tc.disconnect(); } catch {} }   // подпись владения кошельком даётся только при подключении
      waitProof = true;
      tc.setConnectRequestParameters({ state: 'ready', value: { tonProof: d.payload } });
      tc.openModal();
    });
  }
  function mint(card, currency) {
    withTC(async () => {
      try { await tc.connectionRestored; } catch {}
      // платить должен тот же кошелёк, что привязан: на него придёт NFT и с него спишутся CROWN
      if (!tc.connected || !tc.account || tc.account.address.toLowerCase() !== data.walletRaw.toLowerCase()) return connect();
      if (busy) return;
      busy = true;
      try {
        const d = await api('nft/order', { key, card, currency });
        if (d.error) return toast(errText(d.error));
        try { await tc.sendTransaction(d.tx); } catch { return; }
        toast(T('paySent'));
        for (let i = 0; i < 30; i++) {
          await new Promise((r) => setTimeout(r, 6000));
          let st; try { st = await api('nft/order/status', { key, code: d.order.code }); } catch { continue; }
          if (st.state) { data = st.state; if (open()) render(); }
          if (['minted', 'check', 'refund'].includes(st.status)) break;
        }
      } finally { busy = false; }
    });
  }
  async function gift() {
    if (busy) return;
    confirmBox(T('giftOnce'), async () => {
      busy = true;
      try {
        const d = await api('nft/gift', { key });
        if (d.error) return toast(errText(d.error));
        haptic('heavy'); data = d.state; if (open()) render();
      } finally { busy = false; }
    });
  }

  // огонёк засчитан — показываем счёт или новую открытку; после обновления главной держим нашу карточку
  A.wrap((m) => {
    const n = m.nft;
    if (!n) return;
    setTimeout(() => toast(n.welcome ? '💗 ' + T('welcome') : n.earned ? '🎉 ' + T('newCard', n.earned) : '✨ ' + T('spark', n.run)), 900);
    if (open()) refresh();
  }, () => { homeCard(); if (open()) refresh(); });
  homeCard();
})();
