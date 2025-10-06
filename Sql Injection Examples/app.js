// app.js
// Simple Express app that mimics your PHP demo.
// - Creates DB table and inserts sample rows (if not exists).
// - Serves a page with a form to request account info by account_id.
// - Shows two query styles: vulnerable (string concat) and safe (prepared).
// Enter account_id value throw query parameter with the following values to see the difference:
// 1. 1234 (valid id, should return Janani's account)
// 2. 1111 OR 1=1 (SQL injection, vulnerable query returns all rows, safe returns none)
// 3. 9999 (non-existent id, both queries return no rows)

const express = require('express');
const mysql = require('mysql2/promise'); // use promise-based client
const app = express();
const PORT = 3000;

// --- CONFIG: update these to match your MySQL server ---
const DB_CONFIG = {
  host: 'localhost',
  user: 'root',
  password: 'root',
  database: 'booDB',
  waitForConnections: true,
  allowPublicKeyRetrieval: true,
  connectionLimit: 10,
  queueLimit: 0
};

// HTML template function
function renderPage({ queryString, rows, message, account_id }) {
  let rowsHtml = '';
  if (rows && rows.length) {
    rowsHtml += '<table border="0" cellpadding="4" cellspacing="0">';
    rowsHtml += '<tr><th>Account id</th><th>User</th><th>Balance</th></tr>';
    for (const r of rows) {
      rowsHtml += `<tr><td>${r.account_id}</td><td>${r.user_name}</td><td>${r.account_balance}</td></tr>`;
    }
    rowsHtml += '</table>';
  } else if (message) {
    rowsHtml = `<p>${message}</p>`;
  }

  // Present both the constructed query (for demonstration) and results.
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>SQL Injection - Your trusted bank site (Node)</title>
  <style>body{font-family:sans-serif}</style>
</head>
<body>
  <h3>Account information page at your trusted bank (Node)</h3>

  <form method="GET" action="/">
    <label>Account id (readonly):</label><br>
    <input type="text" name="account_id" value="${account_id || '1234'}" readonly><br><br>
    <input type="submit" value="Account details">
  </form>

  <hr>
  <h4>Executed Query (for demo)</h4>
  <pre>${queryString || ''}</pre>

  <h4>Results</h4>
  ${rowsHtml}
</body>
</html>`;
}

// Initialize pool and create table + sample data
async function initDb(pool) {
  // Create DB if not exists (optional; your environment may already have booDB)
  // NOTE: Creating DB requires connection without database selected.
  const adminConn = await mysql.createConnection({
    host: DB_CONFIG.host,
    user: DB_CONFIG.user,
    password: DB_CONFIG.password
  });

  await adminConn.query(`CREATE DATABASE IF NOT EXISTS \`${DB_CONFIG.database}\``);
  await adminConn.end();

  // Now use pool to create table and insert test data
  const createTableSQL = `
    CREATE TABLE IF NOT EXISTS BankAccounts (
      account_id INT NOT NULL PRIMARY KEY,
      user_name VARCHAR(100) NOT NULL,
      account_balance INT NOT NULL
    ) ENGINE=InnoDB;
  `;

  await pool.query(createTableSQL);

  // Insert sample rows (use INSERT IGNORE or check existence to avoid duplicates)
  const inserts = [
    [1234, 'Janani', 12345],
    [1111, 'Pradeep', 100953],
    [2222, 'Vitthal', 997]
  ];

  for (const row of inserts) {
    try {
      // Use INSERT ... ON DUPLICATE KEY to avoid error if id exists
      await pool.execute(
        `INSERT INTO BankAccounts (account_id, user_name, account_balance)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE user_name=VALUES(user_name), account_balance=VALUES(account_balance)`,
        row
      );
    } catch (err) {
      console.error('Insert error:', err);
    }
  }

  console.log('DB initialized (table and sample rows ready).');
}

async function main() {
  const pool = mysql.createPool(DB_CONFIG);

  // Initialize DB (create DB/table and seed)
  await initDb(pool);

  // Root route: show form and results if account_id provided
  app.get('/', async (req, res) => {
    const account_id = req.query.account_id;

    if (!account_id) {
      // show page with default readonly value
      return res.send(renderPage({
        queryString: '',
        rows: null,
        message: 'Enter account_id and click "Account details".',
        account_id: '1234'
      }));
    }

    // For demonstration: show the vulnerable query (string concatenation)
    const vulnerableQuery = `SELECT * FROM BankAccounts WHERE account_id = ${account_id}`;

    // ***** VULNERABLE EXECUTION (do NOT use in production) *****
    // This will demonstrate SQL injection if account_id is attacker-controlled.
    // Commented out actual execution below to avoid encouraging vulnerabilities.
    // const [vulnRows] = await pool.query(vulnerableQuery);

    // ***** SAFE EXECUTION (Use prepared statements / parameterized queries) *****
    // This is the correct way:
    let rows = [];
    let queryUsed = '';
    try {
      // SAFE: parameterized query
      const [safeRows] = await pool.execute('SELECT * FROM BankAccounts WHERE account_id = ?', [account_id]);
      rows = safeRows;
      queryUsed = `Prepared: SELECT * FROM BankAccounts WHERE account_id = ?  (param: ${account_id})`;
    } catch (err) {
      console.error('Query error:', err);
      return res.status(500).send('Database query error.');
    }

    const message = (rows.length === 0) ? 'No results match your search :-(' : null;

    return res.send(renderPage({
      queryString: `-- vulnerable (unsafe) example:\n${vulnerableQuery}\n\n-- safe (used) example:\n${queryUsed}`,
      rows,
      message,
      account_id
    }));
  });

  app.listen(PORT, () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

main().catch(err => {
  console.error('Fatal error starting app:', err);
  process.exit(1);
});
