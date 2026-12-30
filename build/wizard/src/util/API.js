import axios from "axios";
const packageAPI = "/api";

// The API refuses changes without this header (build/monitor/request-guard.js)
const change = async (path, body = {}) =>
    (await axios.post(`${packageAPI}${path}`, body, { headers: { "X-Avado-Request": "1" } })).data;

const API = {
    networkStatus: async () => {
        return (await axios.get(`${packageAPI}/network/status`)).data;
    },
    networkMembers: async () => {
        return (await axios.get(`${packageAPI}/network/members`)).data;
    },
    networkAdd: async (address) => {
        return change(`/network/add/${address}`);
    },
    networkRemove: async (address) => {
        return change(`/network/remove/${address}`);
    },
    networkDelete: async (address) => {
        return change(`/network/delete/${address}`);
    },
    setNodeName: async (address, name) => {
        await change(`/db/set/name_${address}`, name);
    },
    getNodeName: async (address, name) => {
        return (await axios.get(`${packageAPI}/db/get/name_${address}`, name)).data;
    },
    setNetworkName: async (name) => {
        await change("/network/setname", { name });
    },
}

export default API;