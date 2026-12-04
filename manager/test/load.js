// Loads the race engine and the manager's model (no screens) into one context, for Node tests.
// The engine is taken from the built game page (index.html at the top of the repo), or from MG_PAGE.
const fs = require('fs'), path = require('path'), vm = require('vm');
const page = process.env.MG_PAGE || path.join(__dirname, '..', '..', 'index.html');
const html = fs.readFileSync(page, 'utf8'), scripts = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const engine = scripts.find(s => s.includes('race simulation core'));
if (!engine) throw new Error('no race engine found in ' + page);
const src = f => fs.readFileSync(path.join(__dirname, '..', 'src', f), 'utf8');
const files = (process.env.MG_FILES || 'data1.js,model1.js,model2.js,data2.js,bridge.js,goals.js,season.js').split(',');
const code = engine.replace("if (typeof module !== 'undefined') module.exports = SIM;", '') + '\n' + src('tap.js') + '\n' + files.map(src).join('\n').replace(/if \(typeof module !== 'undefined'\) module\.exports = MGR_DATA;/g, '') + '\n;({SIM, MG, MGTAP});';
module.exports = vm.runInThisContext(code, { filename: 'bundle.js' });
