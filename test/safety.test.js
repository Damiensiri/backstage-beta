const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");

const paddocks=fs.readFileSync("paddocks.html","utf8");
const administration=fs.readFileSync("administration.html","utf8");
const adminScript=fs.readFileSync("assets/js/administration.js","utf8");
const realtime=fs.readFileSync("assets/js/status-realtime.js","utf8");
const shell=fs.readFileSync("assets/js/backstage-shell.js","utf8");
const pushSettings=fs.readFileSync("assets/js/backstage-push.js","utf8");
const users=fs.readFileSync("assets/js/users.js","utf8");
const usersPage=fs.readFileSync("users.html","utf8");
const home=fs.readFileSync("index.html","utf8");
const homeSummary=fs.readFileSync("assets/js/home-summary.js","utf8");
const stablePlanning=fs.readFileSync("assets/js/planning.js","utf8");
const staffPage=fs.readFileSync("staff.html","utf8");
const staffScript=fs.readFileSync("assets/js/staff.js","utf8");
const staffStyles=fs.readFileSync("assets/css/staff.css","utf8");

test("le planning Backstage utilise uniquement Cloudflare D1 bêta",()=>{
  assert.match(paddocks,/ecurie-notifications-beta\.damiensiri-pro\.workers\.dev/);
  assert.doesNotMatch(paddocks,/ecurie-notifications-prod/i);
  assert.doesNotMatch(paddocks,/firebase-app-compat|firebase-firestore-compat|firebaseConfig|\.collection\(/);
});

test("les comptes utilisent uniquement le Worker Cloudflare bêta",()=>{
  assert.match(users,/ecurie-notifications-beta\.damiensiri-pro\.workers\.dev/);
  assert.doesNotMatch(users,/firebase/i);
  assert.match(usersPage,/BÊTA · D1/);
  assert.match(shell,/\["Utilisateurs","users\.html"/);
});

test("chaque action paddock sensible appelle l’API D1 bêta",()=>{
  for(const name of ["createBlockage","deleteBlockage","cancelReservation","saveRestriction","deleteRestriction","saveHours"]){
    const start=paddocks.indexOf(`function ${name}`);
    assert.notEqual(start,-1,`${name} doit exister`);
    assert.match(paddocks.slice(start,start+1800),/paddockAdminApi/,`${name} doit utiliser D1`);
  }
});

test("le formulaire de réservation client conserve un vrai bouton de soumission",()=>{
  assert.match(paddocks,/id="adminReservationSubmit" type="submit"/);
  assert.match(paddocks,/if \(!button\.hasAttribute\("type"\)\) button\.type = "button"/);
  assert.match(paddocks,/adminReservationForm"\)\.addEventListener\("submit", createAdminReservation\)/);
});

test("l’administration utilise uniquement Cloudflare bêta",()=>{
  assert.match(adminScript,/ecurie-notifications-beta\.damiensiri-pro\.workers\.dev/);
  assert.doesNotMatch(adminScript,/ecurie-notifications-prod/);
  assert.match(realtime,/ecurie-notifications-beta\.damiensiri-pro\.workers\.dev/);
  assert.doesNotMatch(realtime,/ecurie-notifications-prod/);
  assert.match(administration,/>BÊTA</);
});

test("l’alerte temporaire conserve les horaires et accepte période et couleur",()=>{
  assert.match(administration,/Alerte temporaire d’accueil/);
  assert.match(administration,/id="exceptionEndDate"/);
  assert.match(administration,/id="exceptionColor"/);
  assert.match(administration,/<option value="orange">Orange<\/option>/);
  assert.match(administration,/<option value="red">Rouge<\/option>/);
  assert.match(adminScript,/endDate:elements\.exceptionEndDate\.value/);
  assert.match(adminScript,/color:elements\.exceptionColor\.value/);
});

test("la navigation et les paramètres ne sont pas dupliqués",()=>{
  assert.doesNotMatch(administration,/class="admin-tabs"/);
  assert.match(administration,/data-admin-section="settings"/);
  assert.match(shell,/\["Paramètres","administration\.html\?section=settings"/);
  assert.ok(shell.indexOf('["Paramètres"')>shell.indexOf('["Utilisateurs"'));
});

test("l’éditeur des espaces est une fenêtre modale",()=>{
  assert.match(administration,/class="space-editor-overlay"/);
  assert.match(administration,/role="dialog" aria-modal="true"/);
  assert.match(adminScript,/document\.body\.classList\.add\("space-editor-open"\)/);
});

test("les notifications Backstage utilisent OneSignal et l’API Cloudflare bêta",()=>{
  assert.doesNotMatch(paddocks,/id="enablePushBtn"/);
  assert.match(administration,/id="enablePushBtn"/);
  assert.match(administration,/OneSignalSDK\.page\.js/);
  assert.doesNotMatch(administration,/firebase/i);
  assert.match(pushSettings,/api\/admin\/push\/subscription/);
  assert.match(pushSettings,/ecurie-notifications-beta\.damiensiri-pro\.workers\.dev/);
  assert.match(pushSettings,/186e6f3b-def4-4b8e-8700-650456ff93cc/);
});

test("le nouveau planning utilise uniquement D1 Bêta",()=>{
  assert.match(home,/href="planning\.html(?:\?v=[^"]+)?"/);
  assert.match(shell,/\["Planning","planning\.html"/);
  assert.match(stablePlanning,/ecurie-notifications-beta\.damiensiri-pro\.workers\.dev/);
  assert.doesNotMatch(stablePlanning,/notifications_prod|notifications-prod|production/i);
});

test("le planning salariés est complet et isolé en bêta",()=>{
  assert.match(home,/href="staff\.html"/);
  assert.match(shell,/\["Planning salariés","staff\.html"/);
  assert.ok(shell.indexOf('["Planning salariés"')>shell.indexOf('["Horaires"'));
  assert.ok(shell.indexOf('["Planning salariés"')<shell.indexOf('["Utilisateurs"'));
  assert.match(staffPage,/BÊTA · D1/);
  assert.match(staffPage,/id="printEmployee"/);
  assert.match(staffScript,/ecurie-notifications-beta\.damiensiri-pro\.workers\.dev/);
  assert.match(staffScript,/\/api\/admin\/staff-planning\/copy-month/);
  assert.match(staffScript,/normalized==="amdel"\|\|normalized==="pmdel"/);
  assert.match(staffScript,/normalized==="del"/);
  assert.match(staffScript,/function undoLastChange/);
  assert.match(staffScript,/Dernière modification annulée/);
  assert.match(staffPage,/id="refreshGoogleCalendar"/);
  assert.match(staffScript,/refresh=1/);
  assert.match(staffScript,/function googleWeekHtml/);
  assert.match(staffScript,/grid-row:\$\{row\}/);
  assert.doesNotMatch(staffScript,/notifications_prod|notifications-prod|production/i);
  assert.match(staffStyles,/print-color-adjust:exact!important/);
});

test("l’accueil récapitule uniquement les actions D1 à traiter",()=>{
  for(const id of ["summaryBilling","summaryOrders","summaryRequests","summaryUsers"])assert.match(home,new RegExp(`id="${id}"`));
  for(const endpoint of ["billing","orders","liberte","users"])assert.match(homeSummary,new RegExp(`api/admin/${endpoint}`));
  assert.match(homeSummary,/ecurie-notifications-beta\.damiensiri-pro\.workers\.dev/);
  assert.doesNotMatch(homeSummary,/planning|reservations|prod/i);
});
