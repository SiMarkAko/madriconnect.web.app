// MadriFinder admin credential — SHA-256 hash only, no plaintext here.
// Hash = SHA-256( lowercased_email + ":" + password )
// To change credentials, generate a new hash with:
//   node -e "console.log(require('crypto').createHash('sha256').update('email'.toLowerCase()+':'+'password').digest('hex'))"
// then replace the value below and rebuild the APK.
const ADMIN_HASH = "03e78578b38fad25378c388840977c8b1b7f2c2192a3bfdb6d4067b49170247f";
const ADMIN_NAME = "Mark Argie R. Sarraga";
