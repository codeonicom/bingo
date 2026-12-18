// What a chat app shows for an invite link. It opens the link to build a preview, so the
// page it gets must say what an invite is and nothing about the game or its players.
import { LIVE_ADDRESS } from '../shared/site';

const TITLE = "You've been invited to a game of Bingo";
const TEXT = 'Open the link to take your seat. Free, and no sign-up needed.';
const PICTURE = LIVE_ADDRESS + '/invite.png';
const PICTURE_ALT =
  "Two bingo boards, one line crossed out on each, and the words You're invited to Bingo.";

const set = (content: string) => ({
  element: (tag: Element) => void tag.setAttribute('content', content),
});

/** The app's page with the invite's title, text and picture. The page's script is not touched, so it still opens the game. */
export function invitePage(page: Response): Response {
  return new HTMLRewriter()
    .on('title', { element: (tag) => void tag.setInnerContent(TITLE) })
    .on('meta[name="description"]', set(TEXT))
    .on('meta[property="og:title"]', set(TITLE))
    .on('meta[property="og:description"]', set(TEXT))
    .on('meta[property="og:image"]', set(PICTURE))
    .on('meta[property="og:image:alt"]', set(PICTURE_ALT))
    .on('meta[property="og:url"]', { element: (tag) => void tag.remove() })
    .on('head', {
      element: (tag) => void tag.append('<meta name="robots" content="noindex" />', { html: true }),
    })
    .transform(page);
}
