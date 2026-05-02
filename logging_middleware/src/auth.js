require("dotenv").config();
const axios = require("axios");

const AUTH_URL = "http://20.207.122.201/evaluation-service/auth";

let tokenStore = {
  accessToken: null,
  expiresAt: null,
};

const getAuthPayload = () => ({
  email: process.env.EMAIL,
  name: process.env.NAME,
  rollNo: process.env.ROLL_NO,
  accessCode: process.env.ACCESS_CODE,
  clientID: process.env.CLIENT_ID,
  clientSecret: process.env.CLIENT_SECRET,
});

const isTokenExpired = () => {
  if (!tokenStore.expiresAt) return true;
  return Date.now() >= tokenStore.expiresAt - 60000;
};

const fetchNewToken = async () => {
  try {
    const response = await axios.post(AUTH_URL, getAuthPayload());
    const { access_token, expires_in } = response.data;

    tokenStore.accessToken = access_token;
    // expires_in is a Unix timestamp as per the API response
    tokenStore.expiresAt = expires_in * 1000;

    console.log("[auth] Token fetched successfully");
    return tokenStore.accessToken;
  } catch (error) {
    console.error("[auth] Failed to fetch token:", error.message);
    throw new Error("Authentication failed");
  }
};

const getValidToken = async () => {
  if (!tokenStore.accessToken || isTokenExpired()) {
    return await fetchNewToken();
  }
  return tokenStore.accessToken;
};

module.exports = { getValidToken };