import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../../analytics.js', import.meta.url), 'utf8');
function browser(origin = 'https://sasha2002s.github.io', privacy = {}, {stored={}, session={}, path='/Education/', query=''}={}) {
  const events = {}, requests = [];
  const document = {
    currentScript: { dataset: { endpoint: 'https://analytics.example/collect' } },
    referrer: 'https://www.google.com/search?q=private',
    visibilityState: 'visible',
    addEventListener(name, callback) { events[name] = callback; }
  };
  const navigator = { language: 'de-DE', doNotTrack: null, globalPrivacyControl: false, ...privacy };
  // A tracker accessing persistent storage should fail this test immediately.
  Object.defineProperties(navigator, { localStorage: { get() { throw new Error('browser storage accessed'); } }, cookieEnabled: { get() { throw new Error('cookie accessed'); } } });
  const window = { addEventListener(name, callback) { events[name] = callback; } };
  runInNewContext(source, { location: { origin, pathname: path, href:origin+path+query }, localStorage:{ getItem(key){return stored[key]||null}, removeItem(key){delete stored[key]} }, sessionStorage:{getItem(key){return session[key]||null},setItem(key,value){session[key]=value}}, document, navigator, window, URL, fetch(url, options) { requests.push({ url, options, body: JSON.parse(options.body) }); return Promise.resolve(new Response(null)); } });
  return { requests, events };
}
test('published visit sends a minimal page event once and strips private referral paths', () => {
  const { requests, events } = browser();
  assert.equal(requests.length, 1);
  assert.deepEqual({ ...requests[0].body }, { type: 'pageview', path: '/Education/', referrer: 'https://www.google.com', language: 'de' });
  assert.equal(requests[0].options.credentials, 'omit');
  events.visibilitychange(); assert.equal(requests.length, 1);
  events.pageshow({ persisted: true }); assert.equal(requests.length, 2);
});
test('external and download clicks are categorized without sending link queries', () => {
  const { requests, events } = browser();
  const click = (href, attrs = []) => events.click({ isTrusted: true, target: { closest: () => ({ href, hasAttribute: name => attrs.includes(name) }) } });
  click('https://github.com/Sasha2002s?private=1'); click('https://sasha2002s.github.io/output/pdf/cv.pdf?private=1');
  assert.equal(requests.length, 3);
  assert.equal(requests[1].body.target, 'https://github.com');
  assert.equal(requests[2].body.target, 'https://sasha2002s.github.io/output/pdf/cv.pdf');
  events.click({ isTrusted: false, target: { closest: () => ({ href: 'https://evil.example/', hasAttribute: () => false }) } });
  assert.equal(requests.length, 3);
});
test('local previews and visitor privacy signals send no events', () => {
  for (const [origin, privacy] of [['http://localhost:8000', {}], ['https://sasha2002s.github.io', { doNotTrack: '1' }], ['https://sasha2002s.github.io', { globalPrivacyControl: true }]]) assert.equal(browser(origin, privacy).requests.length, 0);
});
test('owner opt-out and explicit consenting browser preferences',()=>{
  assert.equal(browser(undefined,{}, {stored:{'sasha.analytics.disabled':'1'}}).requests.length,0);
  const token=Date.now()+'.'+'a'.repeat(32);
  assert.equal(browser(undefined,{}, {stored:{'sasha.analytics.consent':token}}).requests[0].body.consent,token);
  assert.ok(!('consent' in browser().requests[0].body));
});
test('only safe campaign fields and intentional MotionBridge conversion events are sent',()=>{
  const {requests,events}=browser(undefined,{}, {path:'/MotionBridge/',query:'?utm_source=Instagram&utm_campaign=launch&email=private'});
  assert.equal(requests[0].body.campaign.source,'instagram');
  assert.equal(requests[0].body.campaign.campaign,'launch');
  assert.ok(!JSON.stringify(requests[0].body).includes('private'));
  const click=href=>events.click({isTrusted:true,target:{closest:()=>({href,hasAttribute:()=>false})}});
  click('altstore-classic://source?url=https%3A%2F%2Fexample.com');
  click('https://github.com/Sasha2002s/MotionBridge-Release');
  assert.equal(requests[1].body.target,'Add to AltStore');
  assert.equal(requests[2].body.target,'MotionBridge download');
});
test('recognized automation and explicit test URL are excluded',()=>{
 assert.equal(browser(undefined,{webdriver:true}).requests.length,0);
 const session={}; assert.equal(browser(undefined,{}, {query:'?analytics=off',session}).requests.length,0);
 assert.equal(browser(undefined,{}, {path:'/Experience/',session}).requests.length,0);
 assert.equal(browser(undefined,{}, {path:'/Experience/',session:{}}).requests.length,1);
});
