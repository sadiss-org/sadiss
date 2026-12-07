import * as dotenv from 'dotenv'

// The server reads its settings while its modules load: auth.ts fills process.env from the
// development .env, and the upload route fixes its folder from UPLOADS_DIR. dotenv never replaces a
// value that is already set, so the test settings are loaded here, before any test imports the server.
dotenv.config({ path: '.env.test' })
