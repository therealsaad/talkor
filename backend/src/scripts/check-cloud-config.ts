import dotenv from 'dotenv'
import {cloudDeploymentChecks} from '../config/cloud-deployment'
dotenv.config()
const checks=cloudDeploymentChecks(process.env),passed=checks.every(c=>c.passed)
console.log(JSON.stringify({checks,passed,scope:'Configuration only; no provider or school release test',studentReleaseCertified:false},null,2))
if(!passed)process.exitCode=1
