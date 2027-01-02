/* #1664 A PORT FROM THE KERNEL, NOT FROM A LIST SOMEBODY MAINTAINS.

   Four route-test files started their servers on fixed ports - 8957, 8958, 8961, 8962, 8963, 8964, 8965, 8967, 8969, 8971, 8972,
   8973 - and two of them used 8963 (social-api and social-voice). node --test runs files concurrently, so those two were racing for
   one port on every run: whichever started second either failed to listen or, worse, talked to the other file's server and asserted
   against its state. The pid-port sweep fixed the files that derived a port from the process id; this is the same fault with the
   derivation removed entirely.

   This asks the kernel for a port instead: bind 0, read what it gave, close, hand it back. The window between close and the server's
   own listen is small and the alternative is a list that has to be kept unique by hand across files nobody reads together. */
import net from 'node:net';

export async function freePort() {
  return await new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}
