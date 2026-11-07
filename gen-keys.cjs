const paillier = require('paillier-bigint');

(async () => {
  const bits = 2048;
  console.log(`Generating ${bits}-bit Paillier key pair...`);
  const { publicKey, privateKey } = await paillier.generateRandomKeys(bits, true);

  const keyPair = {
    election_id: 'student-council-2026',
    n: publicKey.n.toString(),
    g: publicKey.g.toString(),
    lambda: privateKey.lambda.toString(),
    mu: privateKey.mu.toString(),
    bits,
  };

  const fs = require('fs');
  fs.writeFileSync('/tmp/paillier-keys.json', JSON.stringify(keyPair));
  console.log('Keys generated successfully');
  console.log('n length:', keyPair.n.length, 'chars');
})();
