# Printers

Printers are optional. Adding one shows its live status (state, progress, temperatures, file name, filament when the printer reports it) next to your builds, can link a print job to a plate, and can show the camera. Everything about printers is on your chapter's **Printers** tab. The list shows each printer's live status. Owners and editors choose **Add a printer**, pick how the printer is reached (**On your network**, **Through OctoEverywhere** or **Not connected**) and follow the short steps shown on the **Add a printer** page. Open a printer from the list to see its camera and its prints, and to change its settings (hours, whether it prints TPU, preferences, camera, connection, Spoolman weights) or remove it. Settings that cover all printers are at the bottom of the tab, under **For all printers**.

## Hosted or self-hosted

It depends on where the app runs.

- **On your own server (self-hosted):** every option below works. The app runs on your network, so it can reach a printer by its local address, find Elegoo printers, show a printer's own camera address and talk to a Spoolman you run.
- **On a hosted site (a public-mode install run by someone else):** the app runs on the internet, so it cannot see your home network, and a printer address like `192.168.0.50` means nothing to it. Two options work there: a printer reached through an **OctoEverywhere shared link** (OctoEverywhere carries the connection from your printer to the internet) and a printer that is **not connected** (a name only, for logging by hand). Local addresses, finding printers, custom camera addresses and Spoolman are not available on a hosted site. To use those, run the app yourself.
- A hosted site limits how many link printers each workspace and the whole site may have, because every link is a long-lived connection from the server to OctoEverywhere. If you hit the limit the message says so. The site's admin can change the numbers ([Environment reference](environment.md#limits)).

OctoEverywhere and OctoPrint are different things with similar names. OctoEverywhere is a separate remote-access service, not part of OctoPrint. It works with several kinds of printers (OctoPrint, Klipper and Elegoo among them) through a plugin or companion that runs on the printer side. A "shared connection" is a link OctoEverywhere gives you that reaches that printer's own web interface from anywhere. OctoPrint itself has no built-in remote link: without OctoEverywhere (or your own VPN or reverse proxy) it can only be reached on your network, which is the plain **OctoPrint** option below. OctoEverywhere has a free tier; its pages do not say whether shared connections need a paid plan, so check there before you start.

## What works how well

- **In regular use on a real printer:** Elegoo on your network, Elegoo through an OctoEverywhere link (Centauri Carbon), and the Snapmaker U1 on your network (stock firmware: status, a print linked to its plate, and the built-in camera).
- **Run on a real Centauri Carbon with COSMOS:** the Centauri Carbon (COSMOS) option, Klipper (Moonraker) on the network, and Klipper through an OctoEverywhere shared link, as well as changing a printer's connection type. Other Klipper printers have not been tried by the project.
- **Not yet run against real printers by the project:** OctoPrint and Bambu Lab LAN mode on the network, and OctoPrint through an OctoEverywhere link. These are marked Experimental in the app.
- **Not yet confirmed:** whether an OctoEverywhere link carries everything OctoPrint needs (its status requests and the camera) is expected from OctoEverywhere's documentation but has not been checked.

If you try one of these, please report what worked and what did not in the [issue tracker](https://github.com/ayostepht/TMT-Build-Tracker/issues).

## The app is read-only towards your printers

The app reads status. It never moves, heats, pauses, stops or starts anything, and it never sends a file to a printer. The only messages it sends, per brand (the same over an OctoEverywhere link):

| Brand               | What the app sends                                                                                                                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Elegoo (SDCP)       | Status refresh (Cmd 0) and attributes refresh (Cmd 1), both with empty data, and one command, Cmd 386 `{"Enable":1}`: camera on.                                                                                                                     |
| Klipper (Moonraker) | `printer.objects.subscribe`, `server.info` and, once per print, one `GET /server/files/metadata` for the file: all only read.                                                                                                                        |
| Snapmaker U1        | The same as Klipper, plus `printer.objects.list` to see which nozzles exist (all only read), and one command, `camera.start_monitor`: camera on, only while someone watches. The camera picture is read with `GET /server/files/camera/monitor.jpg`. |
| OctoPrint           | HTTP `GET` requests (`/api/job`, `/api/printer`) with your API key.                                                                                                                                                                                  |
| Bambu Lab (LAN)     | Subscribes to the printer's report topic and publishes the `pushall` request, which only asks the printer to resend its full state.                                                                                                                  |
| Not connected       | Nothing. The app never contacts it.                                                                                                                                                                                                                  |

The only commands that are not reads are the two camera-on calls: Elegoo's Cmd 386, sent only to an Elegoo printer (on your network or through its link), and the Snapmaker U1's `camera.start_monitor`, sent only to a stock U1 on your network, and only while someone is watching its camera. Both switch the camera on; neither can move, heat, pause, stop or start anything. These rules are enforced in code (`src/lib/server/printers/adapters/`): the Elegoo adapter and the Moonraker camera code refuse to build any other command, and the U1 call is the only Moonraker method the app can send that is not a read.

Starting a plate in the app (the plate's status badge, then **Where is it printing?**) only tells the app which printer to follow and starts the clock. You start the print at the printer itself.

## Network rules

- The server must reach the printer: it opens the connection, the printer never calls the app.
- A printer or Spoolman host must be on a private address: `10.x`, `172.16-31.x`, `192.168.x`, `100.64-127.x` (for example Tailscale), loopback, or an IPv6 local address. Public addresses are refused (the one exception is an OctoEverywhere shared link, below), as is the cloud-metadata address range. A host name is resolved first and every answer must be private.
- Redirects are never followed (neither for status nor for camera streams).
- Private values such as access codes and API keys are stored encrypted with a key derived from `BETTER_AUTH_SECRET`. They are never returned to the browser or written to logs. Changing the secret means entering them again.
- `TMT_PRINTERS=off` switches the background printer connections off completely.

### Docker networking

Bridge networking (the Docker default) can reach printers on your LAN by IP address, because the app only makes outgoing connections. Add printers by IP address.

The Elegoo **find printers** button uses a UDP broadcast, which does not cross Docker's bridge: it finds nothing in bridge mode. Either add the printer by its IP address, or give the container an address on your LAN (a macvlan or `br0` network, or host networking). With host networking the container uses the server's ports directly: set `PORT` to a free port. On Unraid's `br0` the server itself cannot reach the container unless "Host access to custom networks" is enabled in Docker settings (see the [Unraid guide](unraid.md#5-printers-on-your-network)).

## Elegoo (SDCP)

Centauri Carbon and other printers that speak SDCP. Status comes over a WebSocket on port 3030 (the default in the form); the camera is the printer's own stream at `http://<printer-ip>:3031/video`.

1. Find the printer's IP address on its network screen (or use **find printers** with host or `br0` networking).
2. On the **Printers** tab choose **Add a printer**, then **On your network** and **Elegoo**, and enter that IP address. The mainboard ID is found automatically; fill it in only if status stays empty.
3. For the camera, the app sends the one camera-on command (Cmd 386) and reads the stream. Without that command the printer's camera port answers "camera not ready".

The printer allows only a few simultaneous connections (about five on the Centauri Carbon; observed, not from Elegoo's documentation). If other tools (Elegoo's app, Home Assistant) already use them up, status may fail to connect.

### Through an OctoEverywhere shared link

If you already use OctoEverywhere with the printer, you can use its existing connection instead of using up one of the printer's limited direct connections. On the **Printers** tab choose **Add a printer**, then **Through OctoEverywhere**, pick Elegoo and paste the **shared link**. With a link the address, port and camera address are not needed. This works on a hosted site too.

- The link must look like `https://shared-<token>.octoeverywhere.com` (https, no port, path or query). Anything else is refused, and an OctoEverywhere address typed into the address field is refused: it belongs in the link field.
- The link is a secret: anyone holding it can reach the printer through OctoEverywhere. It is stored encrypted and never shown again; the form offers **Remove link**.
- Status uses the link's WebSocket (`wss://shared-<token>.octoeverywhere.com/websocket`) and the camera is the stream at `/video` on the same host.
- OctoEverywhere links are reached over https only. The server connects to the address it checked, never follows redirects, and drops the connection if the printer side sends a message over 1 MiB or too much data per second.
- An OctoEverywhere link is the only public destination the app will ever connect to; the name must resolve to public addresses only.
- How to create a shared link inside OctoEverywhere is described in OctoEverywhere's own documentation.

## Klipper (Moonraker)

Run on a real Centauri Carbon with COSMOS (Moonraker on the network); other Klipper printers have not been tried by the project. Choose **Klipper (Moonraker)** under **Add a printer**. Moonraker's WebSocket on port 7125 (the default). Add the printer with its IP address. The API key is optional: leave it empty when Moonraker trusts your network (in Moonraker's configuration the machine running this app must be a trusted client), and enter it if Moonraker requires one. The camera address is taken from the webcam list Moonraker reports; you can set your own, which must be on the same address as the printer. The app also reads the slicer's time estimate and layer count from the printing file's metadata on the printer (one extra read-only request per print): time left uses that estimate, and the card shows the layer total (for example "120 layers") when the printer does not report the current layer. This also applies through an OctoEverywhere link.

### Klipper (Moonraker) through an OctoEverywhere shared link

Run on a real Centauri Carbon with COSMOS through an OctoEverywhere shared link; other Klipper printers have not been tried by the project. You need Klipper with OctoEverywhere's companion installed and linked to your OctoEverywhere account, and a shared connection created there. Then, instead of the printer's address, paste an OctoEverywhere **shared link** (the same kind of link as for Elegoo above: `https://shared-<token>.octoeverywhere.com`, stored encrypted, shown once). Status uses the link's Moonraker WebSocket and the camera comes from the link too. Leave the API key empty unless Moonraker requires one. The app asks the link more gently than a local connection and backs off when it does not answer. This works on a hosted site.

## Snapmaker U1

Run end to end on a real stock U1 by the project (status, a print linked to its plate, time left and the camera). The U1's own Moonraker answers on ports 80 and 7125 without a key, reports its four nozzles and which one is active, reports no layer numbers and publishes no webcam. Choose **Snapmaker U1** under **Add a printer** (on your network; it does not work on a hosted site).

1. Stock firmware works: nothing needs to be installed on the printer. The printer and the computer that runs this app must be on the same network.
2. Find the printer's IP address on its touchscreen (network or Wi-Fi settings) or in your router's list of devices.
3. Enter the name and address. Leave the port empty (the app tries 80, then 7125) and the API key empty: a home network does not need one. The model is preselected.
4. Press **Test connection**, then **Add printer**.

**What you get:** state, file name, progress, time left, and bed and nozzle temperatures. All four nozzles show as T1 to T4 with the active one highlighted. Time left uses the slicer's estimate from the printing file, and the card shows the layer total (for example "120 layers") because the U1 does not report the current layer. This is the same file-metadata read as for any Klipper printer (see below).

**Camera:** a U1 added with the **Snapmaker U1** option shows its built-in camera on the **Now printing** card. It is a picture that updates about once a second (stills, not video), with nothing installed on the printer and no camera address to type. It works with **Monitor this printer** unchecked.

How it works: stock firmware only writes camera pictures while a client keeps asking. While someone is watching (and once when you press **Test camera**), the app sends the printer one call, `camera.start_monitor`, over its Moonraker WebSocket about every 5 seconds, and reads the picture at `/server/files/camera/monitor.jpg` about once a second. When the last viewer closes the tile the app stops asking and the printer's camera goes back to sleep on its own. With nobody watching, nothing is sent. This is the one thing the app sends to a U1 that is not a read, the same kind of call as Elegoo's camera-on (see the table above); the app has no code path that sends any other Moonraker command.

If you set a camera address of your own, or the printer's firmware publishes a webcam through Moonraker (for example community firmware with a real stream), that camera is used instead and no wake call is sent.

**paxx12 community firmware:** the camera is served under `/webcam/` and found automatically, so leave **Camera address** empty. If no picture shows, type `http://<U1 address>/webcam/stream.mjpg?fps=15` (or `http://<U1 address>/webcam/snapshot.jpg` for still pictures); the form offers both with a **Use this** button when the model is a Snapmaker U1 on Klipper. The address must be the printer's own.

The progress percentage is worked out by the app from the slicer's time estimate and can differ by a few points from the printer's own screen, which stock firmware does not let the app read. If the tile says "Camera unavailable", please tell us in the issue tracker.

**What you don't get:** an OctoEverywhere link, so a hosted site cannot connect a stock U1 (or show its camera): OctoEverywhere needs a program installed on the printer, which a stock U1 does not have. You can still add it there as **Not connected**.

**If it does not connect:** a 401 (unauthorized) means this app's machine is outside the printer's trusted home-network ranges. Create an API key in the printer's web interface and enter it in the form. If the address is right and nothing answers, see [Troubleshooting](troubleshooting.md). Please tell us how it went in the [issue tracker](https://github.com/ayostepht/TMT-Build-Tracker/issues).

## Centauri Carbon with COSMOS

For an Elegoo Centauri Carbon (first generation) that you flashed with COSMOS, OpenCentauri's open firmware (Klipper with Moonraker). COSMOS replaces Elegoo's protocol, so the **Elegoo on your network** option no longer works on it: use **Centauri Carbon (COSMOS)** under **Add a printer** (on your network; it does not work on a hosted site). It has been run on a real Centauri Carbon with COSMOS; if something does not work for you, please tell us in the [issue tracker](https://github.com/ayostepht/TMT-Build-Tracker/issues).

1. Flash COSMOS by following OpenCentauri's own instructions. The printer keeps its network address.
2. Find the printer's IP address on its screen or in your router's list of devices.
3. Enter the name and address. Leave the port empty (the app tries 80, then 7125: COSMOS serves Moonraker on port 80) and leave the API key empty: COSMOS needs none on your own network. The model is preselected.
4. Press **Test connection**, then **Add printer**.

**What you get:** state, file name, progress, the current layer and the layer total, time left (from the slicer's estimate), bed, nozzle and chamber temperatures, and the camera. The camera is COSMOS's always-on video stream (about 864 x 480): the app takes its address from the webcam list the printer reports (the printer's own address on another port, usually 8080), so there is no camera address to type and nothing is sent to switch it on.

**Slicing:** slice your plates with the COSMOS profile for OrcaSlicer (OpenCentauri provides it), not with Elegoo's stock profile. Layers and progress on the card depend on that profile.

**Already added the printer as Elegoo?** You do not need to remove it: see [Changing a printer's connection type](#changing-a-printers-connection-type).

## OctoPrint

Not yet run against a real printer by the project. Choose **OctoPrint** under **Add a printer**. REST polling on port 80 (the default; change the port if yours differs). An **API key** is required: create an application key in OctoPrint's settings and paste it into the printer form. The camera address is taken from OctoPrint's settings; you can set your own, on the printer's own address.

### OctoPrint through an OctoEverywhere shared link

Not yet run against a real printer by the project. You need OctoPrint with the OctoEverywhere plugin installed and linked to an OctoEverywhere account, and a shared connection created there. The link only carries the connection: the app still talks to OctoPrint's own API through it, which is why OctoPrint's **API key** is still needed. Paste the **shared link** instead of the address, and create an application key in OctoPrint's settings and paste that too. Status is polled through the link (slower and gentler than on your network) and the camera comes from the link. This works on a hosted site.

## Bambu Lab (LAN mode)

Not yet run against a real printer by the project. LAN-only mode over MQTT with TLS on port 8883. In the printer's network settings switch on **LAN mode** (the app does not use Bambu's cloud), then enter:

- the printer's IP address,
- the **LAN access code** (on the printer screen),
- the printer's **serial number**.

Notes: the printer uses a self-signed certificate, so the app does not verify it for this one connection. The camera is **not supported** for Bambu printers (their LAN camera is a proprietary stream), so no camera tile is offered. A Bambu printer cannot be reached through an OctoEverywhere link (LAN mode is a direct connection to the printer), so it needs the app on your own network.

## A printer that is not connected

Choose **Not connected** on the **Add a printer** page when the printer has no connection the app can use, or you simply want to log prints by hand. Give it a name and, if you like, its model. The app never contacts it: there is no address, key or camera and no live status. You still pick it when you start a plate (**Where is it printing?**) and when you log a print. It works on a hosted site and on your own server. A hosted site may limit how many of these a workspace can have.

## Changing a printer's connection type

A printer keeps its name, print history, plate links and Spoolman choice when its connection changes, for example after you flash a Centauri Carbon with COSMOS. On the **Printers** tab open the printer, then under its settings choose **Connection** and **Change connection type…**, pick the new type (for example **Centauri Carbon (COSMOS)**, or **OctoEverywhere link (Klipper)**) and enter the connection details again: the old address, port, API key, camera address and last status are not carried over, because they belonged to the old connection. Nothing changes until you press **Save**; **Keep the current type** undoes the choice.

- **Between OctoEverywhere link types** (for example Elegoo to Klipper to OctoPrint) the saved shared link is reused unless you paste a new one; it is never shown again. Everything else is entered again. A link is never reused for an address on your network: going from a link to a network option needs an address, and going from a network option to a link needs a link.
- **Not connected** is on the list in both directions. Switching a printer to it removes its connection details and the app stops contacting it; switching a not-connected printer to a connection asks for that connection's details.
- On a hosted site only OctoEverywhere links and Not connected can be chosen, and the usual limits on links and on not-connected printers per workspace apply (the printer itself is not counted twice).

## Spoolman and automatic logging

At the bottom of the **Printers** tab, **For all printers** holds a switch to log finished prints automatically and the optional **Spoolman** address (a private address, see above; it opens a sheet with the address, a **Test** button and the choice of who keeps the weights up to date). Neither is needed to use the app. With Spoolman you can link each color of a build to its filament in Spoolman (from the Overview, the build setup or the Design tab), create a missing filament or spool there, and choose in the chapter's **Settings** whether this app or something else keeps Spoolman up to date. Each printer can have its own answer under **Spoolman weights for prints on this printer** in its own settings: for example "Something else" for a printer whose slicer already writes to Spoolman, while the app keeps taking logged grams off the spool for your other printers. A print logged without a printer follows the chapter's choice. Spoolman needs the app on your own network, so it is not available on a hosted site.

## Problems

"Printer shows offline" and "find printers finds nothing": see [Troubleshooting](troubleshooting.md).
