const metadata = await sharp('first-charset.png').metadata();
console.log(metadata);