import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js'
import { getAuth, GoogleAuthProvider, GithubAuthProvider } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js'

const firebaseConfig = {
  apiKey: 'AIzaSyCSBxC7y0rZ9dj_F2M5xMk7PS7wLUOLJfY',
  authDomain: 'dany-protect-app.firebaseapp.com',
  databaseURL: 'https://dany-protect-app-default-rtdb.firebaseio.com',
  projectId: 'dany-protect-app',
  storageBucket: 'dany-protect-app.firebasestorage.app',
  messagingSenderId: '80099166439',
  appId: '1:80099166439:web:59ee49fe88ab366ed5ba42'
}

const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const googleProvider = new GoogleAuthProvider()\nexport const githubProvider = new GithubAuthProvider()
