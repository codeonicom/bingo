// Reads the two stylesheets as text for the themes test, whatever their layout.
//
// themes.test.ts checks colours, rings and halos by reading styles.css and themes.css themselves, so what it checks is
// what is shown. It must not depend on how the files are laid out (one declaration to a line or many, a selector list
// on one line or split over several, a missing last semicolon, either kind of quote in a selector), so that the files
// can be formatted with prettier.

/** A rule: its selector with the layout taken out, and the text between its braces. */
export interface Rule {
  selector: string;
  body: string;
}

/** Every rule, comments left out. Rules inside @media are found too; the at-rule's own line is not a rule. */
export function readRules(text: string): Rule[] {
  return [...text.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
    ([, selector, body]) => ({
      // One space wherever there was any, and double quotes in attribute selectors, as the test writes them.
      selector: selector.replace(/\s+/g, ' ').replace(/'/g, '"').trim(),
      body,
    })
  );
}

/** The variables a rule sets, by name. A value broken over several lines reads as it would on one. */
export function readVariables(body: string): Record<string, string> {
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)(?:;|$)/g)].map(([, name, value]) => [
      name,
      value.replace(/\s*\n\s*/g, ' ').trim(),
    ])
  );
}
