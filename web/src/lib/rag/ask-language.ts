/**
 * The same few questions, in the languages people really ask them in.
 *
 * "如何安装？" and "kaise install kare" mean "How do I install it?", and that
 * question has readers of its own (the install command, the test command, the
 * licence file). So the usual questions are turned into the English they are
 * answered from. Anything else is searched for as it was asked.
 */
type Intent = "install" | "tests" | "contribute" | "licence" | "what";
const ENGLISH: Record<Intent, string> = { install: "How do I install it?", tests: "How do I run the tests?", contribute: "How do I contribute?", licence: "What license is it under?", what: "What does it do?" };

/** Whole questions only. "如何安装插件" (how do I install a plugin) is about the plugin. */
const ASKS: Array<[Intent, RegExp]> = [
  // Chinese
  ["install", /^(?:请问)?(?:如何|怎么|怎样|怎麼)?(?:安装|安裝)(?:它|方法|这个(?:项目|工具|库)?|本项目)?[呢吗]?$/], ["tests", /^(?:请问)?(?:如何|怎么|怎样|怎麼)?(?:运行|執行|执行|跑)(?:单元)?(?:测试|測試)$/],
  ["contribute", /^(?:请问)?(?:如何|怎么|怎样|怎麼)?(?:参与)?(?:贡献|貢獻)(?:代码)?$/], ["licence", /^(?:使用|用)?(?:的是|的)?(?:什么|哪种|什麼)?(?:许可证|许可|协议|授權)(?:是什么)?$/], ["what", /^(?:这个?|它|這)?(?:项目|工具|库)?(?:是什么|是什麼|是做什么的|有什么用|是干什么的)$/],
  // Japanese
  ["install", /^(?:どうやって|どのように)?インストール(?:の?方法|の?手順|する方法)?(?:は|を教えて(?:ください)?|するには|しますか|できますか|すればいいですか)?$/], ["tests", /^(?:どうやって|どのように)?テスト(?:を|の)?(?:実行(?:する)?(?:方法)?|走らせ(?:る|方))(?:は|しますか|するには)?$/],
  ["contribute", /^(?:どうやって)?(?:貢献|コントリビュート)(?:する)?(?:方法|するには)?(?:は|しますか)?$/], ["licence", /^ライセンス(?:は(?:何ですか)?)?$/], ["what", /^(?:これは)?(?:何ですか|何をするもの(?:ですか)?|何ができますか)$/],
  // Korean
  ["install", /^(?:어떻게 )?설치(?: ?방법|하는 (?:방법|법)|하나요|해요|합니까)?(?:은|이 뭐예요)?$/], ["tests", /^(?:어떻게 )?테스트(?:를|는)? ?(?:어떻게 )?(?:실행|돌리)(?: ?방법|하나요|해요|나요)?$/], ["licence", /^라이(?:선|센)스(?:가|는)?(?: 뭐예요| 무엇인가요)?$/],
  // Hindi, and Hindi in Latin letters
  ["install", /^(?:इसे |इसको |यह )?(?:कैसे )?(?:इंस्टॉल|इन्स्टॉल|इंस्टाल) (?:कैसे )?(?:करें|करे|करते हैं|करूं|करूँ)$/], ["install", /^(?:ise |isko |isse |yeh? |ye )?(?:kaise install|install kaise) (?:kare|karen|karein|karu|karoon|karna hai|karte hain?|hoga|hota hai)$/],
  ["tests", /^(?:टेस्ट|टेस्ट्स) कैसे (?:चलाएं|चलाएँ|चलाये|रन करें)$/], ["tests", /^(?:tests? kaise|kaise tests?) (?:chalaye|chalaaye|chalayein|chalau|run kare|run karen|run karu|run karein)$/],
  ["contribute", /^(?:isme |isme[in] )?(?:contribute kaise|kaise contribute) (?:kare|karen|karein|karu|karna hai|kar sakte hain?)$/], ["contribute", /^(?:इसमें )?(?:योगदान|कंट्रीब्यूट) कैसे (?:करें|दें|करे)$/], ["what", /^(?:यह|ये) क्या (?:है|करता है)$/], ["what", /^(?:ye|yeh|yah) kya (?:hai|karta hai)$/],
  // Spanish, Portuguese
  ["install", /^como (?:lo |la |se |puedo |eu |posso )?instal(?:o|a|ar|arlo|arla|ar isso|ar esto)(?: (?:esto|isso|el proyecto|o projeto))?$/], ["tests", /^como (?:se |puedo |eu |posso )?(?:ejecut(?:o|ar|an)|corr(?:o|er)|lanz(?:o|ar)|rod(?:o|ar)|execut(?:o|ar)) (?:los |las |os )?(?:tests|pruebas|testes)$/],
  ["contribute", /^como (?:puedo |posso |eu )?(?:contribu(?:yo|ir|o)|colabor(?:o|ar))$/], ["licence", /^(?:que|cual es la|qual e a) licen(?:cia|ca)(?: (?:tiene|usa|tem))?$/], ["what", /^(?:que|o que) (?:es esto|hace|hace esto|e isso|isso faz|ele faz)$/],
  // French, German
  ["install", /^comment (?:je )?(?:l')?installer?(?: (?:ca|ce projet|cet outil))?$/], ["tests", /^comment (?:je )?(?:lancer?|executer?) les tests$/], ["contribute", /^comment (?:je peux |puis-je )?contribuer$/], ["licence", /^quelle (?:est la )?licence$/], ["what", /^(?:a quoi (?:ca )?sert(?:-il)?(?: ce projet)?|que fait(?:-il| ce projet))$/],
  ["install", /^wie (?:installiere ich (?:es|das|dies)|kann ich (?:es|das) installieren|wird es installiert)$/], ["tests", /^wie (?:fuhre|starte|lasse) ich die tests(?: aus| laufen)?$/], ["contribute", /^wie kann ich (?:beitragen|mitmachen)$/], ["licence", /^(?:welche lizenz(?: hat es)?|unter welcher lizenz(?: steht es)?)$/], ["what", /^was (?:macht es|ist das)$/],
  // Russian
  ["install", /^как (?:это |его )?(?:установить|поставить)(?: (?:это|его|проект))?$/], ["tests", /^как (?:запустить|запускать|прогнать) тесты$/], ["contribute", /^как (?:внести вклад|поучаствовать)$/], ["licence", /^какая (?:тут |здесь |у него )?лицензия$/], ["what", /^что (?:это(?: такое)?|он делает|оно делает)$/],
];
/** Small letters, no accents on Latin ones, no punctuation around it. */
const bare = (q: string) => q.normalize("NFKD").replace(/(\p{Script=Latin})[\u0300-\u036f]+/gu, "$1").normalize("NFKC").toLowerCase().replace(/[\u200c\u200d]/g, "").replace(/^[\s¿¡"'“”「」]+|[\s?!.。？！؟।"'“”「」]+$/gu, "").replace(/\s+/g, " ");

export function inEnglish(question: string): string {
  const q = bare(question);
  return ENGLISH[ASKS.find(([, re]) => re.test(q))?.[0] as Intent] ?? question;
}

const SCRIPTS: Array<[string, RegExp]> = [["Japanese", /[\p{Script=Hiragana}\p{Script=Katakana}]/gu], ["Chinese", /\p{Script=Han}/gu], ["Korean", /\p{Script=Hangul}/gu], ["Hindi", /\p{Script=Devanagari}/gu], ["Russian", /\p{Script=Cyrillic}/gu], ["Arabic", /\p{Script=Arabic}/gu], ["Thai", /\p{Script=Thai}/gu]];
/**
 * The question's language when the docs hardly use its letters. "The docs don't
 * say" would be untrue there: nobody looked in a language they can be read in.
 */
export function notTheirs(question: string, docs: string): string | null {
  for (const [name, letters] of SCRIPTS) {
    const asked = question.match(letters)?.length ?? 0;
    if (asked < 2) continue;
    return (docs.match(letters)?.length ?? 0) < 40 ? name : null;
  }
  return null;
}
