# RECOIL online bringen: Schritt für Schritt

Diese Anleitung führt dich von „VPS gekauft“ bis zum ersten echten Online-Duell. Du brauchst keine
Vorkenntnisse. Rechne beim ersten Mal mit etwa einer Stunde. Du kannst jederzeit unterbrechen, der
Fortschritt bleibt erhalten.

## So liest du die Anleitung

**Zwei Fenster:** Jeder Befehl läuft entweder auf deinem PC oder auf dem Server. Über jedem Block
steht, wo:

- **PC:** Windows-Taste drücken, `PowerShell` tippen, Enter.
- **Server:** dasselbe Fenster oder ein zweites, in dem du dich mit `ssh ...` eingeloggt hast. Du
  erkennst es am Text vor dem Cursor, etwa `recoil@recoil-server:~$`.

**Einfügen:** Befehl kopieren und im Fenster mit Rechtsklick einfügen, dann Enter. Führe die Blöcke
der Reihe nach aus und lies die Zeile „Richtig, wenn“ darunter. Wenn etwas anders aussieht, mach
nicht weiter, sondern schick mir die Ausgabe. Passwörter und den privaten Schlüssel lässt du dabei
bitte weg.

**Zwei Platzhalter:** Ersetze sie überall, auch die Bindestriche und Großbuchstaben:

| Platzhalter             | Was gehört hinein                                        | Wo findest du es            |
| ----------------------- | -------------------------------------------------------- | --------------------------- |
| `DEINE-IP`              | Die IPv4-Adresse des Servers, zum Beispiel `203.0.113.7` | netcup Server Control Panel |
| `recoil.deinedomain.de` | Die Subdomain fürs Spiel, die du dir aussuchst           | deine Entscheidung          |

Wähle die Subdomain gleich endgültig: Spielstände hängen im Browser an dieser Adresse.

**Kurz erklärt:**

- **SSH** ist die verschlüsselte Fernsteuerung des Servers.
- **SSH-Key** ist ein Schlüsselpaar. Der private Teil bleibt auf deinem PC und wird nie
  weitergegeben, der öffentliche Teil (`.pub`) liegt auf dem Server. Das ersetzt das Passwort und
  lässt sich nicht erraten.
- **Git** verwaltet die Versionen des Codes. Es ist auf deinem PC schon eingerichtet, ein Deployment
  nimmt immer den letzten Commit.
- **Docker** verpackt das Spiel in einen abgeschotteten Container und startet ihn nach Abstürzen und
  Neustarts automatisch wieder.
- **Caddy** nimmt die Verbindungen aus dem Internet an und kümmert sich selbst um das
  HTTPS-Zertifikat.
- **DNS** verbindet die Subdomain mit der IP-Adresse des Servers.

## Schritt 1: Prüfen, ob der Server läuft

1. Öffne das netcup Server Control Panel und wähle deinen Server.
2. Dort sollte er als eingeschaltet angezeigt werden.
3. Notiere die **IPv4-Adresse** und, falls angezeigt, die **IPv6-Adresse**.
4. Suche das **Root-Passwort**. netcup zeigt oder schickt es je nach Installationsweg nach der
   Installation. Prüfe auch dein Postfach.

Deine Einstellungen (VIRTIO, UEFI aus, Festplatte zuerst) passen so.

## Schritt 2: SSH-Key auf dem PC erzeugen

**PC:**

```powershell
ssh-keygen -t ed25519 -C "recoil-pc"
```

- Bei `Enter file in which to save the key` einfach Enter drücken.
- Bei `Enter passphrase` ein Passwort für den Schlüssel vergeben und wiederholen. Beim Tippen siehst
  du nichts, das ist normal. Es schützt den Schlüssel, falls jemand an deinen PC kommt.

**Richtig, wenn:** am Ende ein Bild aus Zeichen erscheint (`The key's randomart image is`).

Sichere den Ordner `C:\Users\DEIN-NAME\.ssh` auf einem USB-Stick oder im Passwort-Manager. Ohne ihn
kommst du nur noch über die Notfall-Konsole im netcup-Panel auf den Server.

## Schritt 3: Erster Login und Updates

**PC:**

```powershell
ssh root@DEINE-IP
```

- Bei `Are you sure you want to continue connecting` tippst du `yes` und Enter.
- Danach das Root-Passwort eingeben. Auch hier siehst du beim Tippen nichts.

**Richtig, wenn:** vorne `root@recoil-server` steht. Falls der Login abgelehnt wird, öffne im
netcup-Panel die Bildschirm-Konsole (Screen/VNC) und melde dich dort als `root` an.

**Server:**

```bash
cat /etc/os-release | head -2; hostname
```

**Richtig, wenn:** Ubuntu 24.04 und `recoil-server` erscheinen. Damit ist auch die Installation
bestätigt.

**Server** (kann einige Minuten dauern; fragt ein Dialog etwas zu einer Konfigurationsdatei, bestätige
den Vorschlag mit Enter):

```bash
apt update && apt full-upgrade -y
```

**Server:**

```bash
reboot
```

Die Verbindung bricht ab, das ist gewollt. Warte eine Minute und logge dich wieder ein:

**PC:**

```powershell
ssh root@DEINE-IP
```

## Schritt 4: Eigenen Benutzer anlegen

Du arbeitest künftig nicht mehr als `root`, sondern als Benutzer `recoil`.

**Server:**

```bash
adduser recoil
```

Vergib ein neues, langes Passwort und notiere es: Es wird für `sudo` gebraucht, also für Befehle mit
Admin-Rechten. Die Fragen nach Name und Telefon überspringst du mit Enter, am Ende bestätigst du mit
`Y`.

**Server:**

```bash
usermod -aG sudo recoil
```

Jetzt kommt dein öffentlicher Schlüssel auf den Server. Öffne dafür **ein zweites PowerShell-Fenster**
und lass das erste offen.

**PC (zweites Fenster):**

```powershell
Get-Content "$env:USERPROFILE\.ssh\id_ed25519.pub" | ssh root@DEINE-IP "install -d -m 700 -o recoil -g recoil /home/recoil/.ssh; tr -d '\r' >> /home/recoil/.ssh/authorized_keys; chown recoil:recoil /home/recoil/.ssh/authorized_keys; chmod 600 /home/recoil/.ssh/authorized_keys"
```

Das fragt nach dem Root-Passwort und gibt danach nichts aus.

**PC (zweites Fenster), Kurzname für den Server anlegen:**

```powershell
Add-Content -Encoding ascii -Path "$env:USERPROFILE\.ssh\config" -Value "Host recoil`n  HostName DEINE-IP`n  User recoil"
```

**PC (zweites Fenster), Key testen:**

```powershell
ssh recoil
```

Es wird nur nach der **Passphrase des Schlüssels** gefragt, nicht nach dem Benutzer-Passwort.

**Richtig, wenn:** vorne `recoil@recoil-server` steht. Wirst du nach `recoil@...'s password` gefragt,
funktioniert der Key noch nicht. Dann mach nicht weiter und schick mir die Ausgabe.

**Server (als recoil):**

```bash
sudo whoami
```

**Richtig, wenn:** nach dem Benutzer-Passwort `root` erscheint.

## Schritt 5: Login absichern

Damit gehen Logins nur noch per Key und nicht mehr als `root`. Das erste Fenster mit dem Root-Login
bleibt dabei offen: Es ist dein Rettungsweg, falls etwas schiefgeht.

**Server (als recoil):**

```bash
printf 'PermitRootLogin no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\n' | sudo tee /etc/ssh/sshd_config.d/00-recoil.conf
```

**Server:**

```bash
sudo mkdir -p /run/sshd && sudo sshd -t && sudo systemctl restart ssh && echo OK
```

**Richtig, wenn:** `OK` erscheint.

**Server:**

```bash
sudo sshd -T | grep -E '^(permitrootlogin|passwordauthentication) '
```

**Richtig, wenn:** `permitrootlogin no` und `passwordauthentication no` dastehen.

Öffne ein **drittes** PowerShell-Fenster.

**PC (drittes Fenster):**

```powershell
ssh recoil
```

**Richtig, wenn:** der Login klappt. Tippe dort `exit`.

**PC (drittes Fenster):**

```powershell
ssh root@DEINE-IP
```

**Richtig, wenn:** `Permission denied` erscheint. Erst jetzt schließt du das erste Fenster mit
`exit`. Weiter geht es im Fenster mit `recoil@recoil-server`.

## Schritt 6: Firewall und automatische Updates

**Server:**

```bash
sudo apt install -y ufw curl unattended-upgrades
```

**Server:**

```bash
sudo ufw default deny incoming && sudo ufw default allow outgoing && sudo ufw limit 22/tcp && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw allow 443/udp && sudo ufw --force enable
```

**Server:**

```bash
sudo ufw status verbose
```

**Richtig, wenn:** `Status: active` dasteht und 22, 80 und 443 jeweils auch mit `(v6)` aufgeführt sind.

**Server, automatische Sicherheitsupdates einschalten:**

```bash
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' | sudo tee /etc/apt/apt.conf.d/20auto-upgrades
```

**Server, nötige Neustarts nachts um 4 Uhr erlauben** (laufende Duelle enden dabei, das Spiel startet
danach von selbst):

```bash
printf 'Unattended-Upgrade::Automatic-Reboot "true";\nUnattended-Upgrade::Automatic-Reboot-Time "04:00";\n' | sudo tee /etc/apt/apt.conf.d/52recoil-reboot
```

**Server:**

```bash
sudo unattended-upgrade --dry-run && echo OK
```

**Richtig, wenn:** am Ende `OK` erscheint.

## Schritt 7: Docker installieren

**Server:**

```bash
sudo apt install -y docker.io docker-compose-v2
```

Falls `Unable to locate package` erscheint, führe zuerst das aus und wiederhole dann den Befehl:

```bash
sudo apt install -y software-properties-common && sudo add-apt-repository -y universe && sudo apt update
```

**Server:**

```bash
sudo systemctl enable --now docker && sudo usermod -aG docker recoil
```

**Server** (ab- und wieder anmelden, damit das Recht gilt):

```bash
exit
```

**PC:**

```powershell
ssh recoil
```

**Server:**

```bash
docker compose version && docker ps
```

**Richtig, wenn:** eine Versionsnummer und danach eine leere Tabelle (nur die Kopfzeile) erscheinen.

## Schritt 8: Subdomain auf den Server zeigen lassen

**Server, prüfen, ob IPv6 funktioniert:**

```bash
ping -6 -c 3 2606:4700:4700::1111
```

Merke dir das Ergebnis. Antworten (`0% packet loss`) heißen: IPv6 geht.

**Bei deinem bisherigen Domain-Anbieter** gehst du in die DNS-Einstellungen deiner Domain und legst
die Einträge an. Bestehende Einträge lässt du unberührt, die Webseite läuft also weiter.
Heißt deine Subdomain `recoil.deinedomain.de`, ist der Name `recoil`:

| Typ    | Name     | Wert               | Wann                                     |
| ------ | -------- | ------------------ | ---------------------------------------- |
| `A`    | `recoil` | deine IPv4-Adresse | immer                                    |
| `AAAA` | `recoil` | deine IPv6-Adresse | nur, wenn der Ping oben funktioniert hat |

Lass den `AAAA`-Eintrag weg, wenn der Ping nicht ging: Ein falscher Eintrag kann das Zertifikat und
Besucher mit IPv6 blockieren.

**PC** (nach einigen Minuten; das kann je nach Anbieter auch länger dauern):

```powershell
Resolve-DnsName recoil.deinedomain.de
```

**Richtig, wenn:** deine Server-IP angezeigt wird. Erst dann weitermachen, sonst bekommt Caddy kein
Zertifikat.

## Schritt 9: Domain auf dem Server eintragen

**Server:**

```bash
mkdir -p ~/recoil && echo 'RECOIL_DOMAIN=recoil.deinedomain.de' > ~/recoil/.env && cat ~/recoil/.env
```

**Richtig, wenn:** die Zeile mit deiner echten Subdomain erscheint.

## Schritt 10: Spiel hochladen und starten

Das läuft auf dem PC im Projektordner. Auf diesem Rechner blockiert PowerShell `npm`, deshalb heißt
der Befehl `npm.cmd`.

**PC:**

```powershell
cd C:\Users\DEIN-NAME\Desktop\BrowserGame
```

**PC, prüfen, ob alles committet ist:**

```powershell
git status
```

**Richtig, wenn:** `nothing to commit, working tree clean` erscheint. Hochgeladen wird immer nur der
letzte Commit.

**PC:**

```powershell
npm.cmd run deploy -- recoil
```

Die Passphrase wird zweimal abgefragt. Das erste Mal dauert es mehrere Minuten, weil der Server alles
baut.

**Richtig, wenn:** am Ende `Game server is running.` und `is live` erscheinen.

**PC, die Seite aus dem Internet prüfen:**

```powershell
curl.exe -i https://recoil.deinedomain.de/health
```

**Richtig, wenn:** `HTTP/1.1 200` oder `HTTP/2 200` und `{"ok":true,"rooms":0}` erscheinen. Direkt
nach dem ersten Start kann das Zertifikat bis zu einer Minute brauchen.

## Schritt 11: Das erste echte Online-Duell

1. Öffne `https://recoil.deinedomain.de` im Browser. Das Schloss-Symbol muss da sein.
2. Wähle Duel, dann **Versus a friend**, und erstelle einen Raum.
3. Schick einem Freund den Code oder Link. Er sollte möglichst nicht in deinem WLAN sein, nur dann
   ist es ein echter Internet-Test.
4. Spielt eine Runde und achtet auf diese Fragen:
   - Fühlen sich Treffer fair an?
   - Wirkt der Rückstoß beim Getroffenwerden verzögert?
   - Wie hoch ist der Ping, der im Spiel angezeigt wird?

Schreib mir danach die Antworten, dann kann ich gezielt nachbessern.

## Später: eine neue Version veröffentlichen

**PC** (im Projektordner, nachdem die Änderung committet ist):

```powershell
npm.cmd run deploy -- recoil
```

Spieler laden die neue Version mit dem nächsten Seitenaufruf. Laufende Duelle enden beim Neustart.

**Zurück zu einer älteren Version:** `git log --oneline` zeigt die Commits. Nimm die Kennung am
Zeilenanfang:

```powershell
npm.cmd run deploy -- recoil abc1234
```

## Freundeslisten sichern

Das Spiel speichert auf dem Server nur die Freundeslisten: Spielernamen, Freundescodes und wer mit wem befreundet ist. Sie liegen in einem eigenen Docker-Volume und überstehen jedes Deployment. Ein Backup lohnt sich trotzdem, zum Beispiel vor einem Serverumzug.

**Server, Sicherung erstellen:**

```bash
docker run --rm -v recoil_recoil_data:/data -v ~/recoil:/backup alpine cp /data/friends.json /backup/friends-backup.json
```

**PC, Sicherung auf den PC holen:**

```powershell
scp recoil:recoil/friends-backup.json .
```

## Hilfe bei Problemen

**Logs ansehen (PC):**

```powershell
ssh recoil "cd ~/recoil/app && docker compose --env-file ../.env logs --tail 50"
```

**Status ansehen (PC):**

```powershell
ssh recoil "cd ~/recoil/app && docker compose --env-file ../.env ps"
```

| Was du siehst                           | Was es meist bedeutet                                                                               |
| --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `Permission denied (publickey)`         | Der Key passt nicht oder der Benutzername ist falsch. Nutze die Bildschirm-Konsole im netcup-Panel. |
| `Connection timed out` beim SSH         | Server aus oder Firewall falsch. Prüfe das im netcup-Panel und in dessen Konsole.                   |
| Zertifikatsfehler im Browser            | DNS zeigt noch nicht auf den Server oder ist falsch. Prüfe Schritt 8 und die Logs von `caddy`.      |
| `Cannot reach the game server` im Spiel | Die Domain in `~/recoil/.env` stimmt nicht mit der Adresse im Browser überein.                      |
| `version mismatch: reload the page`     | Dein Browser hat noch die alte Version. Lade die Seite neu.                                         |
| `no space left on device`               | Die Platte ist voll. Abhilfe: `docker system prune -af` auf dem Server.                             |

Wenn du dich ausgesperrt hast: Im netcup-Panel gibt es eine Bildschirm-Konsole, die ohne SSH
funktioniert. Dort kannst du dich mit dem Benutzer `recoil` und seinem Passwort anmelden.

## Optional: Code zusätzlich auf GitHub sichern

Dein Code liegt bisher **nur auf diesem PC**. Für das Deployment brauchst du GitHub nicht, als
Sicherung ist es aber sinnvoll.

1. Lege auf github.com ein Konto an und erstelle ein neues Repository namens `recoil`. Stelle es auf
   **Private** und füge keine README hinzu.
2. Kopiere die Adresse, die GitHub danach anzeigt.

**PC:**

```powershell
git remote add origin https://github.com/DEIN-NAME/recoil.git
```

**PC:**

```powershell
git push -u origin main
```

Beim ersten Mal öffnet sich ein Browserfenster zum Anmelden. Später sicherst du neue Commits mit
`git push`.

## Bevor du es öffentlich machst

- **Laufzeit:** Du hast den Server für einen Monat gebucht. Prüfe im netcup-Konto, ob er sich
  verlängert. Ist er weg, ist auch das Online-Spiel weg. Dort liegen aber keine Spielstände, du kannst
  ihn jederzeit mit dieser Anleitung neu aufsetzen.
- **Impressum und Datenschutz:** Eine öffentlich erreichbare Seite in Deutschland kann
  Pflichtangaben brauchen. Das Spiel verlinkt bisher nicht darauf. Kläre das im Zweifel rechtlich und
  verlinke die Seiten deiner Webseite. Das hier ist keine Rechtsberatung.
- **Was der Server speichert:** Der Spielserver schreibt keine Besucher-Adressen in seine Logs und
  hält sie nur für die Limits im Speicher. Caddy führt in dieser Konfiguration keine Zugriffslogs.

## Danach: Einbindung ins Portfolio

Am einfachsten ist ein Link oder Button auf `https://recoil.deinedomain.de`. Ein Upload des Spiels zu
deinem Webseiten-Anbieter ist dafür nicht nötig. Ein iframe ist möglich, muss aber getestet werden,
denn das Spiel braucht den Mausfang (Pointer Lock).
