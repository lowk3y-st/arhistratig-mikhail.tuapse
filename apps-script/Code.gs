/**
 * Приём ответов опроса сайта Comfortable life.
 * Данные хранятся в вашей приватной Google-таблице, пожелания дублируются письмом.
 * Инструкция: SETUP-ru.md
 */
var OWNER_EMAIL = "M9881843829@icloud.com";
var SHEET_VOTES = "Ответы";
var SHEET_WISHES = "Пожелания";
var SHEET_SUMMARY = "Сводка";
var MAX_TEXT = 1000;

/** Один раз запустите вручную: создаёт листы и сводку. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var votes = sheet_(ss, SHEET_VOTES, ["id", "Время (UTC)", "Ответ", "Язык"]);
  sheet_(ss, SHEET_WISHES, ["id", "Время (UTC)", "Ответ да/нет", "Язык", "Пожелание"]);
  var sum = ss.getSheetByName(SHEET_SUMMARY) || ss.insertSheet(SHEET_SUMMARY, 0);
  sum.clear();
  sum.getRange("A1:B6").setValues([
    ["Сводка опроса", ""],
    ["Да", "=COUNTIF('" + SHEET_VOTES + "'!C:C;\"yes\")"],
    ["Нет", "=COUNTIF('" + SHEET_VOTES + "'!C:C;\"no\")"],
    ["Всего ответов", "=B2+B3"],
    ["Доля «Да», %", "=IF(B4=0;0;ROUND(B2/B4*100;1))"],
    ["Пожеланий", "=MAX(0;COUNTA('" + SHEET_WISHES + "'!A:A)-1)"]
  ]);
  sum.getRange("A1").setFontWeight("bold").setFontSize(14);
  sum.setColumnWidth(1, 200);
  SpreadsheetApp.flush();
}

function sheet_(ss, name, header) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.appendRow(header);
    sh.getRange(1, 1, 1, header.length).setFontWeight("bold");
    sh.setFrozenRows(1);
  }
  return sh;
}

function clean_(v, n) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, n);
}
// protects against spreadsheet formula injection
function safe_(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}
function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function findRow_(sh, id) {
  var n = sh.getLastRow();
  if (n < 2) return -1;
  var ids = sh.getRange(2, 1, n - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return i + 2;
  return -1;
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    var d = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var id = clean_(d.id, 64);
    if (!id) return out_({ ok: false });
    var lang = clean_(d.lang, 5), now = new Date().toISOString();
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    if (d.type === "vote") {
      var v = d.vote === "yes" ? "yes" : d.vote === "no" ? "no" : "";
      if (!v) return out_({ ok: false });
      var sh = sheet_(ss, SHEET_VOTES, ["id", "Время (UTC)", "Ответ", "Язык"]);
      var row = findRow_(sh, id);
      if (row > 0) return out_({ ok: true, dup: true }); // one vote per id, repeats are ignored
      sh.appendRow([id, now, v, lang]);
      return out_({ ok: true });
    }

    if (d.type === "wish") {
      var text = clean_(d.text, MAX_TEXT);
      if (!text) return out_({ ok: false });
      var wsh = sheet_(ss, SHEET_WISHES, ["id", "Время (UTC)", "Ответ да/нет", "Язык", "Пожелание"]);
      if (findRow_(wsh, id) > 0) return out_({ ok: true, dup: true });
      var yn = d.vote === "yes" ? "yes" : d.vote === "no" ? "no" : "";
      wsh.appendRow([id, now, yn, lang, safe_(text)]);
      if (MailApp.getRemainingDailyQuota() > 5) {
        MailApp.sendEmail({
          to: OWNER_EMAIL,
          subject: "Comfortable life: новое пожелание",
          body: "Ответ на вопрос «будете ли пользоваться»: " + (yn === "yes" ? "Да" : yn === "no" ? "Нет" : "не указан") +
                "\nЯзык: " + lang + "\nВремя (UTC): " + now + "\n\n" + text
        });
      }
      return out_({ ok: true });
    }
    return out_({ ok: false });
  } catch (err) {
    return out_({ ok: false });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

// Open in a browser it shows nothing about the data.
function doGet() {
  return ContentService.createTextOutput("Comfortable life survey endpoint");
}
