// All company notification settings and AppSheet approval queues belong to the central API.
import axiosInstance from './AxiosInstance';
import { getAPIEndpoint } from './AccessControl';

const options = config => ({ ...config, baseURL: getAPIEndpoint('DRC') });
const approvalApi = {
  get: (path, config) => axiosInstance.get(path, options(config)),
  post: (path, data) => axiosInstance.post(path, data, options()),
  put: (path, data) => axiosInstance.put(path, data, options()),
  patch: (path, data) => axiosInstance.patch(path, data, options()),
  delete: path => axiosInstance.delete(path, options()),
};
export default approvalApi;
