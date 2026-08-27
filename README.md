# Pingniner Agent

The monitoring agent for [Pingniner](https://pingniner.com) — a small, open-source
Node.js program that collects system metrics from your servers and workstations and
sends them to Pingniner.

It is open source for one reason: this runs as root on your machines, and you should be
able to read exactly what it does before you install it rather than take our word for it.
Everything it collects is listed below, and the code that collects it is in
[`agent.js`](agent.js).

- **Platforms:** Linux, Windows, macOS, BSD (x64 and ARM64)
- **Network:** outbound HTTPS to `ingest.pingniner.com` only. No inbound ports, no
  listening sockets — machines behind NAT or a strict firewall work without any rules.
- **Dependencies:** none to install. The installer downloads its own Node runtime, so
  nothing else on the system is touched.
- **Documentation:** [docs.pingniner.com/agent.html](https://docs.pingniner.com/agent.html)

## What it collects

Metrics are gathered with the open-source
[systeminformation](https://github.com/sebhildebrandt/systeminformation) library.

**Inventory**, collected periodically: system manufacturer, model, serial and UUID; BIOS,
baseboard and chassis; operating system and kernel; CPU; graphics; memory modules; physical
disks and block devices; network interfaces; battery; logged-in users; printers, USB, audio,
Bluetooth and Wi-Fi devices.

**Live metrics**, every minute for servers and every hour for workstations: CPU load broken
down by type, CPU and chipset temperature, memory and swap, filesystem usage per mount, disk
I/O, network throughput per interface, internet latency, running services, process count and
Docker containers.

**It does not** read file contents, filenames, environment variables, configuration files,
database contents, application logs, keystrokes, screen contents or browser activity. It
reads system-level metrics and hardware inventory, nothing else.

Some of this is identifying — hostnames, MAC and IP addresses, hardware serials and
logged-in usernames. Worth knowing before a wide rollout, particularly on staff laptops.

## Build

> This steps assumes you already have node and npm installed on your system. For more information on how to install node and npm please see [here](https://docs.npmjs.com/downloading-and-installing-node-js-and-npm).  
> The minimum supported node version is 20  

To build the agent follow this steps:  

1. Clone this repository

```
git clone https://github.com/pingniner/agent
```

2. Change to agent folder

```
cd agent
```


3. Install dependencies

```
npm install --save-dev
```

4. Run the build script

```
npm run build
``` 

You can find the build file at `build/agent.js`.  

To run the agent: `node build/agent.js run <key> <server/workstation>`



### One-line Install & Initialize

> The installer will automatically download a nodejs binary, the agent and will run the initialization
> All files will be placed in /opt/pingniner, or C:\Program Files\Pingniner on Windows.

On Linux/BSD/MacOS: 
```
curl -L -s -o PingninerInstaller.sh https://github.com/pingniner/agent/releases/latest/download/PingninerInstaller.sh && sudo bash PingninerInstaller.sh <key> <server/workstation>
```


On Windows (PowerShell):  
```
Invoke-WebRequest -Uri https://github.com/pingniner/agent/releases/latest/download/PingninerInstaller.ps1 -OutFile PingninerInstaller.ps1 -UseBasicParsing; powershell -ExecutionPolicy Bypass -File PingninerInstaller.ps1 <key> <server/workstation>
```

Replace <key/>, and <server/workstation> with your actual values.



## Use

### Initialize agent

On Linux/BSD/MacOS:  
```
sudo /opt/pingniner/node /opt/pingniner/agent.js init <key> <server/workstation>
```

On Windows (elevated Command Prompt or PowerShell):  
```
& "C:\Program Files\Pingniner\node.exe" "C:\Program Files\Pingniner\agent.js" init <key> <server/workstation>
```


### Deinitialize agent

On Linux/BSD/MacOS:  
```
sudo /opt/pingniner/node /opt/pingniner/agent.js deinit
```

On Windows:  
```
& "C:\Program Files\Pingniner\node.exe" "C:\Program Files\Pingniner\agent.js" deinit
```


### Uninstall the agent

On Linux/BSD/MacOS:  
```
sudo /opt/pingniner/node /opt/pingniner/agent.js uninstall
```

On Windows:  
```
& "C:\Program Files\Pingniner\node.exe" "C:\Program Files\Pingniner\agent.js" uninstall
```


### Update the agent

On Linux/BSD/MacOS:  
```
sudo /opt/pingniner/node /opt/pingniner/agent.js update
```

On Windows:  
```
& "C:\Program Files\Pingniner\node.exe" "C:\Program Files\Pingniner\agent.js" update
```


### Version information

On Linux/BSD/MacOS:  
```
sudo /opt/pingniner/node /opt/pingniner/agent.js version
```

On Windows:  
```
& "C:\Program Files\Pingniner\node.exe" "C:\Program Files\Pingniner\agent.js" version
```


### Paths information

On Linux/BSD/MacOS:  
```
sudo /opt/pingniner/node /opt/pingniner/agent.js paths
```

On Windows:  
```
& "C:\Program Files\Pingniner\node.exe" "C:\Program Files\Pingniner\agent.js" paths
```



### Run on demand

On Linux/BSD/MacOS: 
```
sudo /opt/pingniner/node /opt/pingniner/agent.js run <key> <server/workstation>
```

On Windows  
```
& "C:\Program Files\Pingniner\node.exe" "C:\Program Files\Pingniner\agent.js" run <key> <server/workstation>
```

## Tests

```
npm test
```

Covers the crontab handling, which is where scheduling has historically gone wrong.

## License

[ISC](LICENSE), matching the `license` field this package has always declared.
