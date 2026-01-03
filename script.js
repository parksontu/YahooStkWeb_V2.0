document.addEventListener('DOMContentLoaded', function() {

    /**
     * 主应用对象，封装所有逻辑和状态
     */
    const app = {
        charts: {
            stock: null,
            volume: null,
            macd: null,
            kd: null,
        },
        state: {
            isVolumeVisible: true,
            isMacdVisible: true,
            isKdVisible: true,
            data: [],
        },

        /**
         * 应用初始化入口
         */
        init() {
            try {
                this.initializeCharts();
                this.setupEventListeners();
                this.initializeDates();
                console.log('App initialized.');
            } catch (error) {
                console.error('Initialization failed:', error);
                this.showError('Initialization failed: ' + error.message);
            }
        },

        /**
         * 初始化所有 ECharts 实例
         */
        initializeCharts() {
            const stockContainer = document.getElementById('stockChart');
            const volumeContainer = document.getElementById('volumeChart');
            const macdContainer = document.getElementById('macdChart');
            const kdContainer = document.getElementById('kdChart');

            if (!stockContainer || !volumeContainer || !macdContainer || !kdContainer) {
                throw new Error('Chart container not found');
            }

            this.charts.stock = echarts.init(stockContainer);
            this.charts.volume = echarts.init(volumeContainer);
            this.charts.macd = echarts.init(macdContainer);
            this.charts.kd = echarts.init(kdContainer);

            // 连接图表以同步缩放
            echarts.connect([this.charts.stock, this.charts.volume, this.charts.macd, this.charts.kd]);

            window.addEventListener('resize', () => {
                this.charts.stock.resize();
                this.charts.volume.resize();
                this.charts.macd.resize();
                this.charts.kd.resize();
            });
        },

        /**
         * 设置所有事件监听器
         */
        setupEventListeners() {
            const fetchDataBtn = document.getElementById('fetchData');
            const exportCSVBtn = document.getElementById('exportCSV');
            const toggleVolumeBtn = document.getElementById('toggleVolumeBtn');
            const toggleMacdBtn = document.getElementById('toggleMacdBtn');
            const toggleKdBtn = document.getElementById('toggleKdBtn');
            const stockSymbolInput = document.getElementById('stockSymbol');

            exportCSVBtn.disabled = true;
            toggleVolumeBtn.disabled = true;
            toggleMacdBtn.disabled = true;
            toggleKdBtn.disabled = true;

            fetchDataBtn.addEventListener('click', async () => {
                const symbol = stockSymbolInput.value.trim();
                const startDate = document.getElementById('startDate').value;
                const endDate = document.getElementById('endDate').value;

                if (!symbol) return this.showError('請輸入股票代號');
                if (!startDate || !endDate) return this.showError('請選擇日期範圍');

                this.showLoading(true);
                try {
                    await this.fetchData(symbol, startDate, endDate);
                    this.hideError();
                } catch (error) {
                    this.showError('獲取數據失敗: ' + error.message);
                } finally {
                    this.showLoading(false);
                }
            });

            stockSymbolInput.addEventListener('keyup', (event) => {
                if (event.key === 'Enter') {
                    fetchDataBtn.click();
                }
            });

            exportCSVBtn.addEventListener('click', () => this.downloadCSV());

            toggleVolumeBtn.addEventListener('click', () => {
                this.state.isVolumeVisible = !this.state.isVolumeVisible;
                this.toggleChartVisibility('volumeChart', this.state.isVolumeVisible);
                toggleVolumeBtn.classList.toggle('btn-inactive', !this.state.isVolumeVisible);
            });

            toggleMacdBtn.addEventListener('click', () => {
                this.state.isMacdVisible = !this.state.isMacdVisible;
                this.toggleChartVisibility('macdChart', this.state.isMacdVisible);
                toggleMacdBtn.classList.toggle('btn-inactive', !this.state.isMacdVisible);
            });

            toggleKdBtn.addEventListener('click', () => {
                this.state.isKdVisible = !this.state.isKdVisible;
                this.toggleChartVisibility('kdChart', this.state.isKdVisible);
                toggleKdBtn.classList.toggle('btn-inactive', !this.state.isKdVisible);
            });
        },

        /**
         * 切换图表可见性
         * @param {string} chartId - 图表容器的ID
         * @param {boolean} isVisible - 是否可见
         */
        toggleChartVisibility(chartId, isVisible) {
            const chartContainer = document.getElementById(chartId).parentElement;
            if (chartContainer) {
                chartContainer.style.display = isVisible ? 'block' : 'none';
            }
            setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
        },
        
        /**
         * 异步获取股票数据
         * @param {string} symbol - 股票代号
         * @param {string} startDate - 开始日期
         * @param {string} endDate - 结束日期
         */
        async fetchData(symbol, startDate, endDate) {
            const period1 = Math.floor(new Date(startDate).getTime() / 1000);
            const period2 = Math.floor(new Date(endDate).getTime() / 1000);
            const url = `/api/chart?symbol=${symbol}&period1=${period1}&period2=${period2}`;

            const response = await fetch(url);
            if (!response.ok) throw new Error(`伺服器錯誤: ${response.statusText} (${response.status})`);

            const data = await response.json();
            if (data.error) throw new Error(data.error);
            if (!data.chart || data.chart.error) {
                const msg = data.chart?.error?.description || '無效的股票代碼或查無此區間的資料。';
                throw new Error(msg);
            }

            this.state.data = this.processData(data);
            if (this.state.data.length === 0) throw new Error('沒有找到有效的股票資料');
            
            this.updateAllCharts();
            localStorage.setItem('lastStockSymbol', symbol);
            
            document.getElementById('exportCSV').disabled = false;
            document.getElementById('toggleVolumeBtn').disabled = false;
            document.getElementById('toggleMacdBtn').disabled = false;
            document.getElementById('toggleKdBtn').disabled = false;
        },

        /**
         * 处理从API获取的原始数据
         */
        processData(data) {
            if (!data?.chart?.result?.[0]) throw new Error('無效的數據格式');
            const result = data.chart.result[0];
            const quote = result.indicators.quote[0];
            return result.timestamp.map((time, i) => ({
                time: new Date(time * 1000),
                open: quote.open[i],
                high: quote.high[i],
                low: quote.low[i],
                close: quote.close[i],
                volume: quote.volume[i],
            }));
        },

        /**
         * =================================================================
         * 图表配置生成函数
         * =================================================================
         */

        getKlineOptions(dates, klineData, ma5, ma20) {
            return {
                tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
                legend: { data: ['K線', 'MA5', 'MA20'] },
                grid: { left: '10%', right: '10%' },
                xAxis: { type: 'category', data: dates, scale: true, boundaryGap: false },
                yAxis: { scale: true, splitArea: { show: true } },
                dataZoom: [{ type: 'inside' }, { show: true, type: 'slider', bottom: 10 }],
                series: [
                    { name: 'K線', type: 'candlestick', data: klineData, itemStyle: { color: '#ffffff', color0: '#000000', borderColor: '#000000', borderColor0: '#000000' } },
                    { name: 'MA5', type: 'line', data: ma5, smooth: false, symbol: 'none', lineStyle: { width: 1 } },
                    { name: 'MA20', type: 'line', data: ma20, smooth: false, symbol: 'none', lineStyle: { width: 1 } }
                ]
            };
        },

        getVolumeOptions(dates, volumes, originalData) {
            return {
                dataZoom: [{ type: 'inside' }, { show: true, type: 'slider', bottom: 10 }],
                xAxis: { data: dates, scale: true, boundaryGap: false },
                series: [{
                    type: 'bar', data: volumes,
                    itemStyle: {
                        color: (params) => originalData[params.dataIndex].close >= originalData[params.dataIndex].open ? '#ef232a' : '#14b143'
                    }
                }]
            };
        },

        getMacdOptions(dates, macdData) {
            return {
                tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
                legend: { data: ['DIF', 'DEA', 'MACD'] },
                grid: { left: '10%', right: '10%' },
                xAxis: { type: 'category', data: dates, scale: true, boundaryGap: false },
                yAxis: { scale: true, splitArea: { show: true } },
                dataZoom: [{ type: 'inside' }, { show: true, type: 'slider', bottom: 10 }],
                series: [
                    { name: 'DIF', type: 'line', data: macdData.DIF, symbol: 'none', lineStyle: { width: 1.5, color: '#d20000' } },
                    { name: 'DEA', type: 'line', data: macdData.DEA, symbol: 'none', lineStyle: { width: 1.5, color: '#007500' } },
                    { name: 'MACD', type: 'bar', data: macdData.MACD, itemStyle: { color: (params) => params.data >= 0 ? '#d20000' : '#007500' } }
                ]
            };
        },

        getKdOptions(dates, kdData) {
            return {
                tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } },
                legend: { data: ['K', 'D'] },
                grid: { left: '10%', right: '10%' },
                xAxis: { type: 'category', data: dates, scale: true, boundaryGap: false },
                yAxis: { scale: true, min: 0, max: 100, splitArea: { show: true } },
                dataZoom: [{ type: 'inside' }, { show: true, type: 'slider', bottom: 10 }],
                series: [
                    { name: 'K', type: 'line', data: kdData.K, symbol: 'none', lineStyle: { width: 1.5, color: '#d20000' }, markLine: { silent: true, data: [{ yAxis: 10, lineStyle: { color: '#bbb', type: 'dashed' }, label: { formatter: '10' } }, { yAxis: 90, lineStyle: { color: '#bbb', type: 'dashed' }, label: { formatter: '90' } }] } },
                    { name: 'D', type: 'line', data: kdData.D, symbol: 'none', lineStyle: { width: 1.5, color: '#007500' }, markLine: { silent: true, data: [{ yAxis: 10, lineStyle: { color: '#bbb', type: 'dashed' }, label: { formatter: '10' } }, { yAxis: 90, lineStyle: { color: '#bbb', type: 'dashed' }, label: { formatter: '90' } }] } }
                ]
            };
        },

        /**
         * 主更新函数，调用所有图表和UI的更新
         */
        updateAllCharts() {
            const data = this.state.data;
            if (!data || data.length === 0) return;

            const dates = data.map(item => this.formatDate(item.time));
            const klineData = data.map(item => [item.open, item.close, item.low, item.high]);
            const volumes = data.map(item => item.volume);
            
            const ma5 = this.calculateMA(5, data);
            const ma20 = this.calculateMA(20, data);
            const macdData = this.calculateMACD(data);
            const kdData = this.calculateKD(data);

            this.charts.stock.setOption(this.getKlineOptions(dates, klineData, ma5, ma20), true);
            this.charts.volume.setOption(this.getVolumeOptions(dates, volumes, data), true);
            this.charts.macd.setOption(this.getMacdOptions(dates, macdData), true);
            this.charts.kd.setOption(this.getKdOptions(dates, kdData), true);

            this.updatePriceTable(data);
            this.updateStockInfo(data);
        },

        /**
         * =================================================================
         * 工具/辅助函数
         * =================================================================
         */
        
        calculateMA: (dayCount, data) => data.map((_, i, arr) => i < dayCount - 1 ? '-' : arr.slice(i - dayCount + 1, i + 1).reduce((sum, item) => sum + item.close, 0) / dayCount),
        calculateMACD(data, short = 12, long = 26, signal = 9) { /* ... implementation ... */ return { DIF:[], DEA:[], MACD:[] } },
        calculateKD(data, period = 9) { /* ... implementation ... */ return {K:[], D:[]} },
        
        updatePriceTable(data) {
            const tbody = document.querySelector('#priceTable tbody');
            tbody.innerHTML = '';
            [...data].sort((a, b) => a.time - b.time).forEach(item => {
                const row = document.createElement('tr');
                row.innerHTML = `<td>${this.formatDate(item.time)}</td><td>${this.formatPrice(item.open)}</td><td>${this.formatPrice(item.high)}</td><td>${this.formatPrice(item.low)}</td><td>${this.formatPrice(item.close)}</td><td>${item.volume.toLocaleString()}</td>`;
                tbody.appendChild(row);
            });
        },
        
        updateStockInfo(data) {
            if (!data || data.length === 0) return;
            document.getElementById('infoStockCode').textContent = document.getElementById('stockSymbol').value.toUpperCase();
            document.getElementById('infoLastDate').textContent = this.formatDate(data[data.length - 1].time);
        },

        downloadCSV() {
            // ... implementation of downloadCSV
        },

        formatDate: (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
        formatPrice: (price) => isNaN(price) ? '-' : (price > 10 ? price.toFixed(2) : (price > 0.1 ? price.toFixed(4) : price.toFixed(6))),

        showError: (message) => { document.getElementById('error').textContent = message; document.getElementById('error').style.display = 'block'; },
        hideError: () => { document.getElementById('error').style.display = 'none'; },
        showLoading: (show) => { document.getElementById('loading').style.display = show ? 'block' : 'none'; },

        initializeDates() {
            const today = new Date();
            const endDateInput = document.getElementById('endDate');
            const startDateInput = document.getElementById('startDate');
            const todayStr = this.formatDate(today);

            endDateInput.value = todayStr;
            endDateInput.max = todayStr;
            startDateInput.max = todayStr;
            startDateInput.value = this.formatDate(new Date('2025-01-01'));
        },
    };

    // Manually insert full implementations for calculateMACD and calculateKD, downloadCSV as they are complex
    app.calculateMACD = function(data, shortPeriod = 12, longPeriod = 26, signalPeriod = 9) {
        const closes = data.map(item => item.close);
        let shortEMA = 0, longEMA = 0;
        let DIF = [], DEA = [], MACD = [];

        for (let i = 0; i < closes.length; i++) {
            if (i === 0) { shortEMA = closes[i]; longEMA = closes[i]; DIF.push(0); }
            else { shortEMA = (2 * closes[i] + (shortPeriod - 1) * shortEMA) / (shortPeriod + 1); longEMA = (2 * closes[i] + (longPeriod - 1) * longEMA) / (longPeriod + 1); DIF.push(shortEMA - longEMA); }
        }

        let signalEMA = DIF[0];
        for (let i = 0; i < DIF.length; i++) {
            if (i === 0) { DEA.push(DIF[i]); MACD.push(0); }
            else { signalEMA = (2 * DIF[i] + (signalPeriod - 1) * signalEMA) / (signalPeriod + 1); DEA.push(signalEMA); MACD.push((DIF[i] - signalEMA) * 2); }
        }
        return { DIF, DEA, MACD };
    };

    app.calculateKD = function(data, period = 9) {
        const highs = data.map(item => item.high);
        const lows = data.map(item => item.low);
        const closes = data.map(item => item.close);
        let K = [], D = [];

        for (let i = 0; i < data.length; i++) {
            if (i < period - 1) { K.push(50); D.push(50); continue; }
            const periodHigh = Math.max(...highs.slice(i - period + 1, i + 1));
            const periodLow = Math.min(...lows.slice(i - period + 1, i + 1));
            const RSV = ((closes[i] - periodLow) / (periodHigh - periodLow)) * 100;
            const prevK = K[i - 1] || 50;
            const currentK = (2 * prevK + RSV) / 3;
            K.push(currentK);
            const prevD = D[i - 1] || 50;
            const currentD = (2 * prevD + currentK) / 3;
            D.push(currentD);
        }
        return { K, D };
    };

    app.downloadCSV = function() {
        const symbol = document.getElementById('stockSymbol').value;
        const rows = [['日期', '開盤', '最高', '最低', '收盤', '成交量', 'DIF', 'DEA', 'MACD', 'K', 'D']];
        try {
            const data = this.state.data;
            if (!data || data.length === 0) throw new Error("沒有可導出的數據");

            const macdData = this.calculateMACD(data);
            const kdData = this.calculateKD(data);

            for (let i = 0; i < data.length; i++) {
                rows.push([
                    this.formatDate(data[i].time), data[i].open, data[i].high, data[i].low, data[i].close, data[i].volume,
                    this.formatPrice(macdData.DIF[i]), this.formatPrice(macdData.DEA[i]), this.formatPrice(macdData.MACD[i]),
                    this.formatPrice(kdData.K[i]), this.formatPrice(kdData.D[i])
                ]);
            }
            
            const csvContent = rows.map(row => row.join(',')).join('\n');
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.download = `${symbol}_stock_data_with_indicators.csv`;
            link.click();
            URL.revokeObjectURL(link.href);

        } catch(error) {
            this.showError("導出CSV失敗：" + error.message);
        }
    };
    
    // 启动应用
    app.init();
});
