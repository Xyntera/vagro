/* #405 a refused join is not a session, and a refusal is any 4xx, not only the 429.
   /join answers 400 for four different things - no name, a name the word filter or the contact-info check rejects, an
   unknown district, a missing adult tick - and all four used to fall into the silent local session: the player was dropped
   into a world that could never save, with no message and no retry. The 429 got this right in #394 and everything else
   went the wrong way, so the test is on the class of answer, not on the one status that was noticed. */
export function isJoinRefusal(status) {
  return typeof status === 'number' && status >= 400 && status < 500;
}
