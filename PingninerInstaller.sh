#!/bin/sh
#
#////////////////////////////////////////////////////////////
#===========================================================
# Pingniner Linux Agent - Installer v2.0
#===========================================================
# Set environment
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

# Clear the screen
clear


KEY=$1
TYPE=$2

# Get platform and architecture
PLATFORM=$(uname -s)
ARCH=$(uname -m)


LOG=/tmp/pingniner.log

echo "-------------------------------------"
echo " Welcome to Pingniner Agent Installer"
echo "-------------------------------------"
echo " "


# Are we running as root
if [ $(id -u) != "0" ]; then
	echo "Installer needs to be run with root priviliges"
	echo "Try again with root privilileges"
	exit 1;
fi


# Is the server key parameter given ?
if [ $# -lt 2 ]; then
	echo "The server key or type is missing"
	echo "Exiting installer"
	exit 1;
fi


# Is CURL available?
if [  ! -n "$(command -v curl)" ]; then
	echo "CURL is required, please install curl and try again."
	echo "Exiting installer"
	exit 1;
fi


# Remove previous installation
if [ -f /opt/pingniner/agent.js ]; then
	# Remove folder
	rm -rf /opt/pingniner
fi


mkdir -p /opt/pingniner >> $LOG 2>&1


if [ "$PLATFORM" = "Linux" ]; then

	if [ "$ARCH" = "x86_64" ]; then
		echo "Installing for Linux x86_64."
		NODE=node-linux-x64
		if [ -f /etc/redhat-release ]; then
			os_name=$(cat /etc/redhat-release)
			if [[ $os_name == *"CentOS Linux release 7"* ]] || [[ $os_name == *"CentOS Linux release 6"* ]]; then
				NODE=node16-linux-x64
			fi
		fi
		curl -L -s -o /opt/pingniner/node https://github.com/pingniner/agent/releases/latest/download/$NODE >> $LOG 2>&1
	fi

	if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
		echo "Installing for Linux ARM64."
		curl -L -s -o /opt/pingniner/node https://github.com/pingniner/agent/releases/latest/download/node-linux-arm64 >> $LOG 2>&1
	fi

elif [ "$PLATFORM" = "Darwin" ]; then

	if [ "$ARCH" = "x86_64" ]; then
		echo "Installing for MacOS x86_64."
		curl -L -s -o /opt/pingniner/node https://github.com/pingniner/agent/releases/latest/download/node-darwin-x64 >> $LOG 2>&1
	fi

	if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
		echo "Installing for MacOS ARM64."
		curl -L -s -o /opt/pingniner/node https://github.com/pingniner/agent/releases/latest/download/node-darwin-arm64 >> $LOG 2>&1
	fi

elif [ "$PLATFORM" = "FreeBSD" ]; then

	if [ "$ARCH" = "x86_64" ]; then
		echo "Installing for FreeBSD x86_64."
		curl -L -s -o /opt/pingniner/node https://github.com/pingniner/agent/releases/latest/download/node-linux-x64 >> $LOG 2>&1
	fi

	if [ "$ARCH" = "aarch64" ] || [ "$ARCH" = "arm64" ]; then
		echo "Installing for FreeBSD ARM64."
		curl -L -s -o /opt/pingniner/node https://github.com/pingniner/agent/releases/latest/download/node-linux-arm64 >> $LOG 2>&1
	fi

else

	rm -rf /opt/pingniner
	echo "Unsupported platform: $PLATFORM"
	echo "Exiting installer"
	exit 1;

fi


# Download the agent
curl -L -s -o /opt/pingniner/agent.js https://github.com/pingniner/agent/releases/latest/download/agent.js >> $LOG 2>&1

chmod +x /opt/pingniner/node

# Run init, showing its output and keeping a copy in the log.
#
# The status has to be smuggled out through a file: this is #!/bin/sh, so there
# is no PIPESTATUS, and a pipeline's status is the last command's - tee's, which
# is always 0. Without this the installer reported success over the top of an
# agent that had failed to schedule itself and would never run.
STATUS_FILE=$(mktemp)
{ /opt/pingniner/node /opt/pingniner/agent.js init "$KEY" "$TYPE" 2>&1; echo $? > "$STATUS_FILE"; } | tee -a "$LOG"
STATUS=$(cat "$STATUS_FILE")
rm -f "$STATUS_FILE"

if [ "$STATUS" -ne 0 ]; then
	echo " "
	echo "-------------------------------------"
	echo " Installation FAILED "
	echo "-------------------------------------"
	echo " "
	echo "The agent was downloaded but could not schedule itself, so it will not run."
	echo "See $LOG for details."
	echo " "
	# The installer is deliberately left in place so it can be re-run once the
	# cause is fixed, without downloading it again.
	exit 1
fi

echo " "
echo "-------------------------------------"
echo " Installation Completed "
echo "-------------------------------------"


# Attempt to delete this installer
if [ -f "$0" ]; then
	rm -f "$0"
fi