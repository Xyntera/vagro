/* #1613 THE PASSPORT'S KEEP-LINE, AS A FUNCTION, SO A PIN CAN DRIVE IT RATHER THAN GREP FOR IT.

   The first version of this fix left the sentence inside app.js and the pin asserted the strings were present in the source. The
   second reader inverted the behaviour - the minted branch computed its sentence and threw it away, the mint sentence was always
   returned - and the pin stayed green: it proved the words existed in the file, not that the card said them. A pin on a string is
   not a pin on a decision, so the decision lives here, in a module small enough to import in a test and call three times.

   `collection` is what the chain module reports for the connected wallet: null when it has not answered yet, an object with an
   nftId when the wallet holds a passport, and an object without one when it holds none. Three inputs, three sentences, no state. */
export function passportKeepLine(collection) {
  if (!collection) return 'Checking this wallet for an on-chain passport...';
  return collection.nftId
    ? 'Passport NFT #' + collection.nftId + ' keeps them across devices.'
    : 'Mint one on-chain to keep them across devices.';
}
