const User = require('../models/User')
const generateToken = require('../utils/generateToken')

const allowedRoles = ['learner', 'tutor']

// Helper to strip internal fields
const sanitizeUser = ({ _id, fullName, email, role, createdAt, isVerified }) => ({
  id: _id,
  fullName,
  email,
  role,
  createdAt,
  isVerified: isVerified || false,
})

/** ---------------------------------------------------
 *  GET /api/auth/status?email=...
 *  Returns registration status and role (if registered)
 */
const getStatus = async (req, res) => {
  try {
    const raw = (req.query.email || '').trim().toLowerCase()
    if (!raw) return res.status(400).json({ message: 'Email required' })
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(raw)) {
      return res.status(400).json({ message: 'Invalid email format' })
    }
    const user = await User.findOne({ email: raw }, { role: 1 })
    if (!user) return res.json({ registered: false })
    return res.json({ registered: true, role: user.role })
  } catch (e) {
    console.error('Status endpoint error:', e)
    return res.status(500).json({ message: 'Unable to verify registration' })
  }
}

/** ---------------------------------------------------
 *  POST /api/auth/register
 */
const register = async (req, res) => {
  try {
    const { fullName, email, password, role } = req.body
    if (!fullName || !email || !password || !role) {
      return res.status(400).json({ message: 'All fields are required.' })
    }
    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ message: 'Role must be learner or tutor.' })
    }
    // Ensure DB connection
    const mongoose = require('mongoose')
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        message: 'Database is not available. Please install and start MongoDB to create an account. The server is running in offline mode.',
      })
    }
    const normalizedEmail = email.trim().toLowerCase()
    const existing = await User.findOne({ email: normalizedEmail })
    if (existing) {
      return res.status(409).json({ message: 'An account with that email already exists.' })
    }
    const user = await User.create({ fullName, email: normalizedEmail, password, role })
    const token = generateToken(user._id.toString())
    return res.status(201).json({ user: sanitizeUser(user), token })
  } catch (error) {
    console.error('Register error:', error.name, error.message)
    if (
      error.name === 'MongoServerError' ||
      error.message?.includes('MongoServerError') ||
      error.message?.includes('MongooseServerSelectionError') ||
      error.message?.includes('buffering timed out') ||
      error.name === 'MongooseError'
    ) {
      return res.status(503).json({ message: 'Database connection failed.' })
    }
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: error.message || 'Validation failed.' })
    }
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with that email already exists.' })
    }
    return res.status(500).json({ message: error.message || 'Unable to register user.' })
  }
}

/** ---------------------------------------------------
 *  POST /api/auth/login
 */
const login = async (req, res) => {
  try {
    const { email, password } = req.body
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' })
    }
    const mongoose = require('mongoose')
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        message: 'Database is not available. Please install and start MongoDB to sign in. The server is running in offline mode.',
      })
    }
    const normalizedEmail = email.trim().toLowerCase()
    const user = await User.findOne({ email: normalizedEmail })
    if (!user) {
      return res.status(401).json({
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Email not registered. Please register first.',
      })
    }
    const passwordMatches = await user.comparePassword(password)
    if (!passwordMatches) {
      return res.status(401).json({
        code: 'INCORRECT_PASSWORD',
        message: 'Incorrect password.',
      })
    }
    const token = generateToken(user._id.toString())
    return res.json({ user: sanitizeUser(user), token })
  } catch (error) {
    console.error('Login error:', error.name, error.message, error.stack)
    if (
      error.name === 'MongoServerError' ||
      error.message?.includes('MongoServerError') ||
      error.message?.includes('MongooseServerSelectionError') ||
      error.message?.includes('buffering timed out') ||
      error.name === 'MongooseError'
    ) {
      return res.status(503).json({ message: 'Database connection failed.' })
    }
    return res.status(500).json({ message: error.message || 'Unable to sign in.' })
  }
}

module.exports = { getStatus, register, login }
