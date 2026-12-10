/* rule.ts: who may submit, said the same way everywhere. Sign in with your Supabase account, be on your city's list
   (from Luma, with this email or one you add), and a host checks you in at the door on the day. Anyone may vote once
   signed in. The line under a city's header, Get ready, the submit sheet, the editor server and every refusal read
   from here, so the words cannot drift apart. */

export const HOW_TO_SUBMIT = 'To submit, sign in with your Supabase account, be on your city’s list from Luma, and get checked in by a host at the door.';

/* refusals */
export const notListed = (city: string) => 'You can vote, but only people on ' + city + '’s list can submit. Registered on Luma with another email? Add it in your account, or ask a host at the door.';
/* the place under the address signed in sits on the person's other account (they added this address there) */
export const onOtherAccount = (city: string, account: string, built: boolean) => 'Your ' + city + ' place is on your other account, ' + account + '. ' + (built ? 'Your project is there too: sign in with that account to change it.' : 'Sign in with that account to submit, or move the place here in your account.');
export const notListedAnywhere = 'Only people registered on Luma can submit. You can still vote. Registered with another email? Add it in your account.';
export const notInRoom = (city: string) => 'You’re on ' + city + '’s list. To submit, get checked in by a host at the door.';

/* for someone already on a list (the line under their city's header, the account sheet) */
export const IN_ROOM_NEXT = 'Checked in: you can submit.';
/* the submit sheet when the person is not checked in yet */
export const checkInStep = (city: string) => 'You’re on ' + city + '’s list. A host checks you in at the door, then you can submit.';
export const NOT_SAVED = 'Not saved yet. Your links stay here until you’re checked in.';
/* for the editor */
export const EDITOR_ROOM = 'Your agent can submit once a host has checked you in.';

/* the email sign-in, when its switch is off */
export const EMAIL_OFF = 'Sign in with your Supabase account.';
