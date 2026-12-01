import { connect, showError } from './connect.ts'

connect().then(endpoint => window.location.replace(endpoint), showError)
