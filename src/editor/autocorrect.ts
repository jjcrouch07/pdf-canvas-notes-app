import { Extension, InputRule } from "@tiptap/core";

/** Common typos (lowercase) and their fixes. Only whole words are matched, when the word is finished. */
export const AUTOCORRECT: Record<string, string> = {
  teh: "the", hte: "the", adn: "and", nad: "and", taht: "that", thsi: "this", jsut: "just", wich: "which", untill: "until",
  becuase: "because", beacuse: "because", wuold: "would", shoudl: "should", coudl: "could", thier: "their", freind: "friend",
  recieve: "receive", recieved: "received", beleive: "believe", acheive: "achieve", wierd: "weird", definately: "definitely",
  seperate: "separate", occured: "occurred", occassion: "occasion", tommorow: "tomorrow", accomodate: "accommodate",
  goverment: "government", enviroment: "environment", calender: "calendar", existance: "existence", independant: "independent",
  neccessary: "necessary", publically: "publicly", refered: "referred", succesful: "successful", tendancy: "tendency",
  truely: "truly", writting: "writing", begining: "beginning", comming: "coming", diffrent: "different", embarass: "embarrass",
  maintainance: "maintenance", mispell: "misspell", noticable: "noticeable", persistant: "persistent", priviledge: "privilege",
  questionaire: "questionnaire", sieze: "seize", supercede: "supersede", threshhold: "threshold", tounge: "tongue", vaccum: "vacuum",
};

/** The fix for a finished word, matching its capitals (Teh to The, TEH to THE); null when the word is not a listed typo. */
export function correctWord(word: string): string | null {
  const fix = AUTOCORRECT[word.toLowerCase()];
  if (!fix) return null;
  if (word.length > 1 && word === word.toUpperCase()) return fix.toUpperCase();
  if (word[0] !== word[0].toLowerCase()) return fix[0].toUpperCase() + fix.slice(1);
  return fix;
}

// A word that starts the text or follows a non-word character, then the space or punctuation that finishes it.
const FINISHED_WORD = /(?:^|[^\w'’])([A-Za-z]+)([\s.,;:!?)\]"”])$/;

export const Autocorrect = Extension.create({
  name: "autocorrect",
  addInputRules() {
    return [
      new InputRule({
        find: FINISHED_WORD,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.to);
          if ($from.parent.type.spec.code) return null;
          const word = match[1];
          const fixed = correctWord(word);
          if (!fixed) return null;
          // The match is leading char (optional) + word + the finishing character; fix only the word.
          const from = range.from + (match[0].length - match[2].length - word.length);
          const to = from + word.length;
          if (state.doc.rangeHasMark(from, to, state.schema.marks.code)) return null;
          state.tr.insertText(fixed, from, to);
        },
      }),
    ];
  },
});
