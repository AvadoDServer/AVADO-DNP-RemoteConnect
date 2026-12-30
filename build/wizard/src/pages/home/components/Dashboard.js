import React from "react";
import spinner from "../../../assets/spinner.svg";
import API from "../../../util/API";
import CTE from "react-click-to-edit";
import { CopyToClipboard } from 'react-copy-to-clipboard';
// import downloadandroid from "../../../assets/download-android.svg";
// import downloadios from "../../../assets/download-ios.svg";
// import downloadmac from "../../../assets/download-mac.svg";
// import downloadwin from "../../../assets/download-win.svg";
import ReactTooltip from 'react-tooltip';
import { faCopy, faTrash } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import "./Dashboard.css";

// const baseurl = "https://download.zerotier.com/RELEASES/1.6.6/dist";

const ClickToCopy = ({ children, text }) => {
    const [copied, setCopied] = React.useState(false);
    return (

        <span className="icon-text">
            <span>{children}</span>&nbsp;
            <CopyToClipboard text={text}
                className="icon"
                onCopy={() => {
                    setCopied(true)
                    setTimeout(() => { setCopied(false) }, 2000);
                }}>
                <FontAwesomeIcon
                    icon={faCopy}
                />
            </CopyToClipboard>
            {copied && (<span className="is-size-6">&nbsp;Copied!</span>)}
        </span>
    )
}

const Comp = () => {

    const [showSpinner, setShowSpinner] = React.useState(true);
    const [network, setNetwork] = React.useState();
    const [networkMembers, setNetworkMembers] = React.useState();
    const [problem, setProblem] = React.useState("");
    // const [copied, setCopied] = React.useState(false);

    // React.useEffect(() => {
    //     setTimeout(() => {
    //         setCopied(false);
    //         ReactTooltip.rebuild()
    //     }, 4000);
    //     ReactTooltip.rebuild()
    // }, [copied]);

    const fetchMembers = async () => {
        const m = await API.networkMembers();
        // during an update of this app the answer can be something else
        if (Array.isArray(m)) {
            setNetworkMembers(m.filter(Boolean));
        }
    }

    // Shows a change only after the AVADO confirmed it: a tick that looks
    // removed while the device still has access would be dangerous.
    const change = async (send) => {
        try {
            await send();
            await fetchMembers();
            setProblem("");
        } catch (e) {
            setProblem("Your change was not saved. Reload this page and try again.");
        }
    }

    React.useEffect(() => {
        let timer, stopped = false, loaded = false;
        const refresh = async () => {
            try {
                if (!loaded) {
                    const n = await API.networkStatus();
                    if (n && n.networkid && n.network && n.status) {
                        setNetwork(n);
                        setShowSpinner(false);
                        loaded = true;
                    }
                }
                if (loaded) {
                    await fetchMembers();
                }
            } catch (e) {
                // Remote Connect is still starting, or being updated: try again
            }
            if (!stopped) {
                timer = setTimeout(refresh, loaded ? 5000 : 2000);
            }
        };
        refresh();

        return (() => {
            stopped = true;
            clearTimeout(timer);
        })

    }, []);

    if (showSpinner) {
        return (
            <section className="is-medium">
                <div className="">
                    <div className="container">
                        <div className="columns is-mobile">
                            <div className="column is-8-desktop is-10 is-offset-1  has-text-centered">
                                <p className="has-text-weight-semibold">Loading…</p>
                                <div className="spacer"></div>
                                <img alt="spinner" src={spinner} />
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        );
    }
    const setAuth = (address, authorized) =>
        change(() => authorized ? API.networkAdd(address) : API.networkRemove(address));

    const networkTable = () => {
        if (!networkMembers) {
            return null;
        }
        // the AVADO itself is also part of the network, since it's the network owner we don't want it to be managed.
        // So filter it out
        const externalMembers = networkMembers.filter((member) => { return member.address !== network.status.address })
        const renderedMembers = externalMembers.length > 0 ? externalMembers.map((member) => {

            return (
                <tr key={member.address}>
                    <td width="5%"><input type="checkbox" checked={member.authorized} onChange={() => { setAuth(member.address, !member.authorized) }} /></td>
                    <td data-tip="click to edit">{member.address}</td>
                    <td>{member.authorized && member.ipAssignments && member.ipAssignments.length > 0 ? (<>yes</>) : (<>no</>)}</td>
                    <td>

                        <CTE

                            inputClassName="input is-small"
                            initialValue={member.name}
                            endEditing={(value) => {
                                change(() => API.setNodeName(member.address, { value }));
                            }}
                        />

                    </td>
                    <td>
                        <button
                            disabled={member.authorized}
                            className="button is-small"
                            onClick={() => {
                                change(() => API.networkDelete(member.address));
                            }}><span>Remove</span><span className="icon is-small"><FontAwesomeIcon
                                icon={faTrash}
                            /></span></button>
                    </td>
                </tr>
            );
        }) : (
            <tr><td colSpan="5">No devices yet. Join this network from a device and it appears here within a few seconds.</td></tr>
        );

        return (
            <div className="card-table">

                <div className="content">
                    <table className="table">
                        <thead>
                            <tr>
                                <th>Allowed</th>
                                <th>Node ID</th>
                                <th>Connected</th>
                                <th>Name</th>
                                <th></th>
                                {/* <th>Qualification or relegation</th> */}
                            </tr>
                        </thead>
                        <tbody>
                            {renderedMembers}
                        </tbody>
                    </table>
                </div>
            </div>

        )
    }

    return (
        <>
            <ReactTooltip />
            <section className="is-medium">
                <div className="columns is-mobile">
                    <div className="column is-8-desktop is-10">
                        <h1 className="title">Remote Connect</h1>
                    </div>
                </div>
                <p className="lead">Let your computer, tablet or phone reach this AVADO from anywhere. Read the <a target="_blank" rel="noopener noreferrer" href="https://docs.ava.do/your-avado/connecting-to-your-avado/set-up-remote-connect-+-zerotier">setup instructions</a> first.</p>

                <section className="is-medium">
                    <div className="set_setting">
                        <h3>My AVADO network</h3>


                        <table className="table no-lines">
                            <tbody>
                                <tr>
                                    <td>ID</td>
                                    <td>
                                        <ClickToCopy text={network && network.networkid}>{network && network.networkid}</ClickToCopy>
                                    </td>
                                </tr>
                                <tr>
                                    <td>Name</td>
                                    <td>
                                        <CTE
                                            inputClassName="input"
                                            initialValue={network.network.name}
                                            endEditing={(value) => {
                                                change(() => API.setNetworkName(value));
                                            }}
                                        />
                                    </td>
                                </tr>

                            </tbody>
                        </table>
                    </div>
                </section>
                <section className="is-medium">
                    <div className="set_setting">
                        <h3>Devices</h3>
                        {problem && <p role="alert" className="problem">{problem}</p>}
                        {networkTable() || (<>No devices yet</>)}
                    </div>
                </section>
                <br />
                {/* <div className="notification is-link">
                    <p>If you're looking for the old VPN connection page - please go <a target="_top" href="http://my.ava.do/#/devices">here</a>.<br/>Please note that the VPN package will be removed in future versions</p>
                </div> */}
                {/* 
                <h1 className="title is-1 is-spaced">Setup instructions</h1>

                <h3 className="title is-4 is-spaced">On your laptop/phone</h3>
                <ol>
                    <li>1. Download and install the Remote Connect client for your device</li>
                    <li>

                        <a href={`${baseurl}/ZeroTier%20One.msi`} target="_blank" rel="noopener noreferrer" title="Windows">
                            <span className="icon is-large">
                                <img alt="Download" src={downloadwin} />
                            </span>
                        </a>
                        <a href={`${baseurl}/ZeroTier%20One.pkg`} target="_blank" rel="noopener noreferrer" title="Mac">
                            <span className="icon is-large">
                                <img alt="Download" src={downloadmac} />
                            </span>
                        </a>
                        <a href="https://play.google.com/store/apps/details?id=com.zerotier.one" target="_blank" rel="noopener noreferrer" title="Android">
                            <span className="icon is-large">
                                <img alt="Download" src={downloadandroid} />
                            </span>
                        </a>
                        <a href="https://itunes.apple.com/us/app/zerotier-one/id1084101492?mt=8" target="_blank" rel="noopener noreferrer" title="iOS">
                            <span className="icon is-large">
                                <img alt="Download" src={downloadios} />
                            </span>
                        </a>
                        <br />
                    </li>
                    <li>2. From the client - join the network <b>{network.networkid}</b> and check these checkboxes <b>Allow managed</b>, <b>"Allow DNS"</b> and <b>"Allow Global"</b></li>
                </ol>
                <br /><br />
                <h3 className="title is-4 is-spaced">On your AVADO</h3>
                <ol>
                    <li>3. Your device will show up in the member-list below after a few seconds (you can click the description to edit the name of the device)</li>
                    <li>4. Check the checkbox to allow access from that device to your avado</li>
                </ol>
                <br /><br />
                <h3 className="title is-4 is-spaced">On your laptop/phone</h3>
                <ol>
                    <li>5. disconnect from the AVADO WiFi and connect back to your home WiFi</li>
                    <li>6. wait until the client's status says <b>"OK"</b> (it might say "REQUESTING_CONFIGURATION" for a minute or so - just wait until this disappears)</li>
                    <li>7. now try connecting to <a href="http://my.ava.do">http://my.ava.do</a> <b>"OK"</b></li>
                </ol> */}

            </section>
            <br /><br />

        </>
    );

};

export default Comp;