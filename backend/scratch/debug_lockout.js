import axios from 'axios';

const API_URL = 'http://localhost:5000/api';

async function testLockout() {
  const username = `lockout_${Math.floor(Math.random() * 100000)}`;
  const lockoutTester = {
    username,
    email: `${username}@example.com`,
    password: 'SecurePassword123!',
    bio: 'Lockout debug test'
  };

  try {
    console.log('Registering user...');
    await axios.post(`${API_URL}/auth/register`, lockoutTester);
    console.log('Registration successful!');

    for (let i = 1; i <= 6; i++) {
      console.log(`\nAttempt #${i}: Trying login with incorrect password...`);
      try {
        const response = await axios.post(`${API_URL}/auth/login`, {
          email: lockoutTester.email,
          password: 'IncorrectPassword1!'
        });
        console.log(`Attempt #${i} succeeded?! Status: ${response.status}`);
      } catch (err) {
        console.log(`Attempt #${i} failed:`);
        console.log(`  Status:  ${err.response?.status}`);
        console.log(`  Message: ${JSON.stringify(err.response?.data)}`);
      }
    }
  } catch (err) {
    console.error('Error during lockout testing:', err.message);
  }
}

testLockout();
