// Where to write when something is wrong: at the foot of every page, and under the rules in a room.
import { CONTACT_ADDRESS } from '../shared/site';

export function Contact() {
  return (
    <p className="contact">
      Something wrong? Write to <a href={'mailto:' + CONTACT_ADDRESS}>{CONTACT_ADDRESS}</a>
    </p>
  );
}
