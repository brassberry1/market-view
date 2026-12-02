/* Dugar Portfolio 2.10.1 - mutual fund codes that brokers put where a stock symbol / ISIN would be.
 * Angel One (and other brokers that use Morningstar / Yahoo data) export mutual funds held in demat with a
 * Morningstar SecId such as 0P0001RK6R (Yahoo shows the same fund as 0P0001RK6R.BO) in the symbol or ISIN column.
 * These are mutual funds, not shares: they are classified as MF, priced from AMFI / mfapi.in by their AMFI scheme
 * code, and never shown in "Not trading".
 * Pure functions: browser (window.MfCodes) and node (module.exports). */
(function (root) {
  'use strict';

  // Morningstar SecId (0P + 8) and Morningstar fund id (F0000 + 5)
  var MS_RE = /^(0P[0-9A-Z]{8}|F0000[0-9A-Z]{5})$/;
  var MS_SCAN = /(?:^|[^0-9A-Z])(0P[0-9A-Z]{8}|F0000[0-9A-Z]{5})(?:[.\-](?:BO|NS|BSE|NSE|MF))?(?![0-9A-Z])/;
  var MF_ISIN_RE = /^INF[A-Z0-9]{8}\d$/;

  // Codes already looked up (Morningstar SecId -> AMFI scheme code + scheme name). Built 30 Nov 2026 from Yahoo
  // Finance fund names (0P0001RK6R.BO = "HDFC Pharma and Healthcare Dir Gr") matched to mfapi.in schemes; only
  // matches with the same plan (Direct / Regular) and option (Growth / IDCW) are kept.
  var BUNDLED = {
    '0P0001RK6R': { code: '152082', name: 'HDFC Pharma and Healthcare Fund - Direct Plan - Growth Option' },
    '0P00005UUJ': { code: '101539', name: "Sundaram Mid Cap Fund - Regular Plan - GROWTH" },
    '0P00005UYJ': { code: '100669', name: "UTI - Flexi Cap Fund. - Regular Plan - Growth" },
    '0P00005V00': { code: '102394', name: "UTI - Mid Cap Fund - Regular Plan - Growth" },
    '0P00005V18': { code: '102252', name: "HSBC Flexi Cap Fund - Regular Plan - Growth" },
    '0P00005V7E': { code: '101922', name: "Canara Robeco Flexi Cap Fund - Regular Plan - GROWTH OPTION" },
    '0P00005VC9': { code: '100177', name: "Quant Small Cap Fund - Regular Plan - Growth Option" },
    '0P00005VCH': { code: '101065', name: "Quant Mid Cap Fund - Regular Plan - Growth Option" },
    '0P00005VDC': { code: '100473', name: "Franklin India Mid Cap Fund - Regular Plan - Growth" },
    '0P00005VDE': { code: '100520', name: "Franklin India Flexi Cap Fund - Regular Plan - Growth" },
    '0P00005VDG': { code: '103360', name: "Franklin India Small Cap Fund - Regular Plan - Growth" },
    '0P00005WDC': { code: '103734', name: "Quantum Liquid Fund - Direct Plan - Growth Option" },
    '0P00005WDG': { code: '103490', name: "Quantum Value Fund - Direct Plan - Growth Option" },
    '0P00005WFN': { code: '108594', name: "BANDHAN Flexi Cap Fund - Regular Plan - Growth" },
    '0P00005WHR': { code: '102328', name: "Tata Mid Cap Fund - Regular Plan - Growth Option" },
    '0P00005WLZ': { code: '101762', name: "HDFC Flexi Cap Fund - Regular Plan - Growth Option" },
    '0P00005WUH': { code: '102875', name: "Kotak Small Cap Fund - Regular Plan - Growth" },
    '0P00005WV0': { code: '100313', name: "LIC MF Flexi Cap Fund - Regular Plan - Growth" },
    '0P00005X04': { code: '102528', name: "ICICI Prudential Mid Cap Fund - Regular Plan - Growth" },
    '0P00008TPO': { code: '104908', name: "Kotak Mid Cap Fund - Regular Plan - Growth" },
    '0P000093TC': { code: '105503', name: "Invesco India Mid Cap Fund - Regular Plan - Growth" },
    '0P00009J3J': { code: '105989', name: "DSP Small Cap Fund - Regular Plan - Growth" },
    '0P00009J3K': { code: '105758', name: "HDFC Mid Cap Fund - Regular Plan - Growth Option" },
    '0P00009QCW': { code: '106823', name: "ICICI Prudential Small Cap Fund - Regular Plan - Growth" },
    '0P0000A4KC': { code: '140225', name: "Edelweiss Mid Cap Fund - Regular Plan - Growth" },
    '0P0000AEKG': { code: '130502', name: "HDFC Small Cap Fund - Regular Plan - Growth Option" },
    '0P0000IQJD': { code: '109830', name: "Quant Flexi Cap Fund - Regular Plan - Growth Option" },
    '0P0000IUHD': { code: '109522', name: "JM Flexi Cap Fund - Regular Plan - Growth Option" },
    '0P0000JXIT': { code: '111549', name: "Quantum ELSS Tax Saver Fund - Direct Plan - Growth Option" },
    '0P0000KV36': { code: '112090', name: "Kotak Flexi Cap Fund - Regular Plan - Growth" },
    '0P0000TJHA': { code: '115270', name: "Union Flexi Cap Fund - Regular Plan - Growth Option" },
    '0P0000XUY2': { code: '120591', name: "ICICI Prudential Small Cap Fund - Direct Plan - Growth" },
    '0P0000XUYF': { code: '120381', name: "ICICI Prudential Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XV09': { code: '118364', name: "BANDHAN LIQUID Fund - Direct Plan - Growth" },
    '0P0000XV0E': { code: '118419', name: "Bandhan Large & Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XV0H': { code: '118479', name: "BANDHAN LARGE CAP FUND - Direct Plan - Growth" },
    '0P0000XV0P': { code: '118421', name: "Bandhan Focused Fund - Direct Plan - Growth" },
    '0P0000XV0S': { code: '118469', name: "BANDHAN Infrastructure Fund - Direct Plan - Growth" },
    '0P0000XV14': { code: '118482', name: "BANDHAN Nifty 50 Index Fund - Direct Plan - Growth" },
    '0P0000XV16': { code: '118424', name: "BANDHAN Flexi Cap Fund - Direct Plan - Growth" },
    '0P0000XV1H': { code: '118481', name: "Bandhan Value Fund - Direct Plan - Growth" },
    '0P0000XV1I': { code: '118473', name: "BANDHAN ELSS - Tax Saver Fund - Direct Plan - Growth" },
    '0P0000XV3V': { code: '120488', name: "JM Focused Fund - Direct Plan - Growth Option" },
    '0P0000XV3W': { code: '120486', name: "JM Value Fund - Direct Plan - Growth Option" },
    '0P0000XV40': { code: '120490', name: "JM Large Cap Fund - Direct Plan - Growth Option" },
    '0P0000XV4C': { code: '120406', name: "JM Liquid Fund - Direct Plan - Growth Option" },
    '0P0000XV4Y': { code: '120492', name: "JM Flexi Cap Fund - Direct Plan - Growth Option" },
    '0P0000XV54': { code: '120494', name: "JM ELSS - Tax Saver Fund - Direct Plan - Growth Option" },
    '0P0000XV59': { code: '140196', name: "Edelweiss Liquid Fund - Direct Plan - Growth" },
    '0P0000XV5C': { code: '140228', name: "Edelweiss Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XV5I': { code: '120152', name: "Kotak Large Cap Fund - Direct Plan - Growth" },
    '0P0000XV5R': { code: '119775', name: "Kotak Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XV6E': { code: '119766', name: "Kotak Liquid Fund - Direct Plan - Growth" },
    '0P0000XV6I': { code: '120164', name: "Kotak Small Cap Fund - Direct Plan - Growth" },
    '0P0000XV6O': { code: '120166', name: "Kotak Flexi Cap Fund - Direct Plan - Growth" },
    '0P0000XV6P': { code: '120158', name: "Kotak Large & Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XV6Q': { code: '119773', name: "Kotak ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0000XV7A': { code: '151129', name: "HSBC Balanced Advantage Fund - Direct Plan - Growth" },
    '0P0000XV7H': { code: '151113', name: "HSBC Value Fund - Direct Plan - Growth" },
    '0P0000XV8K': { code: '151078', name: "HSBC ELSS Tax saver Fund - Direct Plan - Growth" },
    '0P0000XV8V': { code: '120264', name: "LIC MF Flexi Cap Fund - Direct Plan - Growth" },
    '0P0000XV91': { code: '120267', name: "LIC MF Large Cap Fund - Direct Plan - Growth" },
    '0P0000XV96': { code: '120307', name: "LIC MF Nifty 50 Index Fund - Direct Plan - Growth" },
    '0P0000XV9C': { code: '120351', name: "LIC MF Infrastructure Fund - Direct Plan - Growth" },
    '0P0000XV9G': { code: '120249', name: "LIC MF Liquid Fund - Direct Plan - Growth" },
    '0P0000XV9L': { code: '120270', name: "LIC MF ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0000XV9P': { code: '118857', name: "Mirae Asset Liquid Fund - Direct Plan - Growth" },
    '0P0000XVA0': { code: '118825', name: "Mirae Asset Large Cap Fund - Direct Plan - Growth" },
    '0P0000XVAA': { code: '130503', name: "HDFC Small Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVAE': { code: '130498', name: "HDFC Large & Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVBV': { code: '149664', name: "Sundaram Liquid Fund (Formerly Known as Principal Cash Management Fund) - Direct Plan - GROWTH" },
    '0P0000XVCO': { code: '149669', name: "Sundaram Multi Cap Fund (Formerly Known as Principal Multi Cap Growth Fund) - Direct Plan - GROWTH" },
    '0P0000XVCR': { code: '149533', name: "Sundaram Focused Fund (Formerly Known as Principal Focused Multicap Fund) - Direct Plan - GROWTH" },
    '0P0000XVCZ': { code: '149570', name: "Sundaram ELSS Tax Saver Fund - Direct Plan - GROWTH" },
    '0P0000XVDF': { code: '118650', name: "Nippon India Multi Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVEL': { code: '118692', name: "Nippon India Focused Fund - Direct Plan - Growth Option" },
    '0P0000XVER': { code: '118701', name: "Nippon India Liquid Fund - Direct Plan - Growth Option" },
    '0P0000XVF1': { code: '118724', name: "Nippon India Consumption Fund - Direct Plan - Growth Option" },
    '0P0000XVFK': { code: '118759', name: "Nippon India Pharma Fund - Direct Plan - Growth Option" },
    '0P0000XVFQ': { code: '118769', name: "Nippon India Quant Fund - Direct Plan - Growth Option" },
    '0P0000XVFT': { code: '118784', name: "Nippon India Value Fund - Direct Plan - Growth Option" },
    '0P0000XVFY': { code: '118778', name: "Nippon India Small Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVG6': { code: '118632', name: "Nippon India Large Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVGP': { code: '120392', name: "Invesco India Large Cap Fund - Direct Plan - Growth" },
    '0P0000XVGS': { code: '120357', name: "Invesco India Large & Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XVH6': { code: '120405', name: "Invesco India Infrastructure Fund - Direct Plan - Growth" },
    '0P0000XVHA': { code: '139390', name: "Invesco India Liquid Fund - Direct Plan - Growth" },
    '0P0000XVHC': { code: '120413', name: "Invesco India Multi Cap Fund - Direct Plan - Growth" },
    '0P0000XVHE': { code: '120403', name: "Invesco India Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XVJM': { code: '119700', name: "SBI INFRASTRUCTURE FUND - Direct Plan - Growth" },
    '0P0000XVJQ': { code: '119598', name: "SBI Large Cap Fund - Direct Plan - Growth" },
    '0P0000XVJT': { code: '119727', name: "SBI FOCUSED FUND - Direct Plan - Growth" },
    '0P0000XVL8': { code: '119800', name: "SBI LIQUID FUND - Direct Plan - Growth" },
    '0P0000XVL9': { code: '119723', name: "SBI ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0000XVNE': { code: '119595', name: "Sundaram Consumption Fund (Formerly Known as Sundaram Rural and Consumption Fund) - Direct Plan - GROWTH" },
    '0P0000XVNP': { code: '119581', name: "Sundaram Mid Cap Fund - Direct Plan - GROWTH" },
    '0P0000XVNY': { code: '119549', name: "Sundaram Value Fund - Direct Plan - GROWTH" },
    '0P0000XVOB': { code: '119178', name: "Tata Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVOJ': { code: '119202', name: "Tata Large & Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVOQ': { code: '119231', name: "Tata Value Fund - Direct Plan - Growth Option" },
    '0P0000XVP2': { code: '119259', name: "Tata Indo-Global Infrastructure Fund-Direct Plan Growth" },
    '0P0000XVPD': { code: '119160', name: "Tata Large Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVRX': { code: '119292', name: "Union Flexi Cap Fund - Direct Plan - Growth Option" },
    '0P0000XVS0': { code: '119303', name: "Union Liquid Fund - Direct Plan - Growth Option" },
    '0P0000XVS4': { code: '119307', name: "Union ELSS Tax Saver Fund (Formerly Union Tax Saver (ELSS) Fund - Direct Plan - Growth Option" },
    '0P0000XVSO': { code: '120662', name: "UTI - Flexi Cap Fund. - Direct Plan - Growth" },
    '0P0000XVSQ': { code: '120715', name: "UTI ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0000XVT2': { code: '120728', name: "UTI - Infrastructure Fund - Direct Plan - Growth" },
    '0P0000XVTC': { code: '120656', name: "UTI - Large Cap Fund - Direct Plan - Growth" },
    '0P0000XVTG': { code: '120726', name: "UTI - Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XVTR': { code: '120468', name: "Axis Focused Fund - Direct Plan - Growth Option" },
    '0P0000XVU7': { code: '120503', name: "Axis ELSS- Tax Saver Fund - Direct Plan - Growth Option" },
    '0P0000XVUB': { code: '120389', name: "Axis Liquid Fund - Direct Plan - Growth Option" },
    '0P0000XVUG': { code: '120665', name: "UTI Large & Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XW00': { code: '118278', name: "Canara Robeco Large and Mid Cap Fund - Direct Plan - GROWTH OPTION" },
    '0P0000XW02': { code: '118275', name: "Canara Robeco Flexi Cap Fund - Direct Plan - GROWTH OPTION" },
    '0P0000XW06': { code: '118273', name: "Canara Robeco Consumption Fund - Direct Plan - GROWTH OPTION" },
    '0P0000XW0M': { code: '118267', name: "Canara Robeco Infrastructure Fund - Direct Plan - GROWTH OPTION" },
    '0P0000XW0O': { code: '118269', name: "Canara Robeco Large Cap Fund - Direct Plan - GROWTH OPTION" },
    '0P0000XW0R': { code: '118305', name: "Canara Robeco Liquid Fund - Direct Plan - GROWTH OPTION" },
    '0P0000XW1O': { code: '119096', name: "DSP Focused Fund - Direct Plan - Growth" },
    '0P0000XW21': { code: '119125', name: "DSP Liquid Fund - Direct Plan - Growth" },
    '0P0000XW24': { code: '119212', name: "DSP Small Cap Fund - Direct Plan - Growth" },
    '0P0000XW2T': { code: '119242', name: "DSP ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0000XW2X': { code: '119250', name: "DSP Large Cap Fund - Direct Plan - Growth" },
    '0P0000XW43': { code: '118617', name: "Edelweiss Large Cap Fund - Direct Plan - Growth" },
    '0P0000XW4E': { code: '120823', name: "Quant Multi Cap Fund - Direct Plan - Growth Option" },
    '0P0000XW4J': { code: '120828', name: "Quant Small Cap Fund - Direct Plan - Growth Option" },
    '0P0000XW4O': { code: '120833', name: "Quant Infrastructure Fund - Direct Plan - Growth Option" },
    '0P0000XW4R': { code: '120837', name: "Quant Liquid Fund - Direct Plan - Growth Option" },
    '0P0000XW4V': { code: '120841', name: "Quant Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0000XW4X': { code: '120843', name: "Quant Flexi Cap Fund - Direct Plan - Growth Option" },
    '0P0000XW51': { code: '120847', name: "Quant ELSS Tax Saver Fund - Direct Plan - Growth Option" },
    '0P0000XW57': { code: '118531', name: "Franklin India Large Cap Fund - Direct Plan - Growth" },
    '0P0000XW5J': { code: '118533', name: "Franklin India Mid Cap Fund - Direct Plan - Growth" },
    '0P0000XW5L': { code: '118535', name: "Franklin India Flexi Cap Fund - Direct Plan - Growth" },
    '0P0000XW5N': { code: '118525', name: "Franklin India Small Cap Fund - Direct Plan - Growth" },
    '0P0000XW5P': { code: '118540', name: "Franklin India ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0000XW5R': { code: '118537', name: "Franklin India Technology Fund - Direct Plan - Growth" },
    '0P0000XW6R': { code: '118935', name: "HDFC Value Fund - Direct Plan - Growth Option" },
    '0P0000XW75': { code: '118950', name: "HDFC Focused Fund - Direct Plan - Growth Option" },
    '0P0000XW77': { code: '118955', name: "HDFC Flexi Cap Fund - Direct Plan - Growth Option" },
    '0P0000XW7X': { code: '118979', name: "HDFC Infrastructure Fund - Direct Plan - Growth Option" },
    '0P0000XW89': { code: '119091', name: "HDFC Liquid Fund - Direct Plan - Growth Option" },
    '0P0000XW8F': { code: '118989', name: "HDFC Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0000XW8Z': { code: '119060', name: "HDFC ELSS - Tax Saver Fund - Direct Plan - Growth Option" },
    '0P0000XW91': { code: '119018', name: "HDFC Large Cap Fund - Direct Plan - Growth Option" },
    '0P0000XW95': { code: '120038', name: "HSBC Liquid Fund - Regular Plan - Direct" },
    '0P0000XW9A': { code: '120030', name: "HSBC Large Cap Fund - Direct Plan - Growth" },
    '0P0000XW9L': { code: '120046', name: "HSBC Flexi Cap Fund - Direct Plan - Growth" },
    '0P0000XWAT': { code: '120586', name: "ICICI Prudential Large Cap Fund (erstwhile Bluechip Fund) - Direct Plan - Growth" },
    '0P0000XYOA': { code: '118620', name: "Edelweiss ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0000YU94': { code: '122389', name: "Motilal Oswal Focused Fund - Direct Plan - Growth" },
    '0P0000YWL0': { code: '122640', name: "Parag Parikh Flexi Cap Fund - Regular Plan - Growth" },
    '0P0000YWL1': { code: '122639', name: "Parag Parikh Flexi Cap Fund - Direct Plan - Growth" },
    '0P000101RY': { code: '125345', name: "360 ONE Liquid Fund - Direct Plan - GROWTH Option" },
    '0P00013DE2': { code: '129647', name: "Union Small Cap Fund - Regular Plan - Growth Option" },
    '0P00013DE4': { code: '129649', name: "Union Small Cap Fund - Direct Plan - Growth Option" },
    '0P00014G9P': { code: '131355', name: "BANDHAN Balanced Advantage Fund - Direct Plan - Growth" },
    '0P00014GLS': { code: '132756', name: "Tata ELSS - Tax Saver Fund - Direct Plan - Growth Option" },
    '0P00014KAU': { code: '131580', name: "360 ONE Focused Fund - Direct Plan - GROWTH Option" },
    '0P000159Q0': { code: '133386', name: "Motilal Oswal ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P00015BYS': { code: '140355', name: "Edelweiss Flexi Cap Fund - Regular Plan - Growth" },
    '0P00015BYU': { code: '140353', name: "Edelweiss Flexi Cap Fund - Direct Plan - Growth" },
    '0P00015FX4': { code: '133710', name: "LIC MF Large & Mid Cap Fund - Direct Plan - Growth" },
    '0P00015I1Q': { code: '133836', name: "PGIM India Flexi Cap Fund - Regular Plan - Regular Growth" },
    '0P00015I1S': { code: '133839', name: "PGIM India Flexi Cap Fund - Direct Plan - Direct Growth" },
    '0P000175WC': { code: '135601', name: "PGIM India ELSS Tax Saver Fund - Direct Plan - Direct Growth" },
    '0P00017844': { code: '135781', name: "Mirae Asset ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0001A98O': { code: '141226', name: "Mahindra Manulife Multi Cap Fund - Direct Plan - Growth" },
    '0P0001BCQR': { code: '141642', name: "Axis Balanced Advantage Fund - Direct Plan - Growth Option" },
    '0P0001BURC': { code: '141927', name: "Axis Flexi Cap Fund - Regular Plan - Growth Option" },
    '0P0001BURF': { code: '141925', name: "Axis Flexi Cap Fund - Direct Plan - Growth Option" },
    '0P0001CBYS': { code: '142038', name: "Union Balanced Advantage Fund - Direct Plan - Growth Option" },
    '0P0001CEVZ': { code: '142109', name: "Mahindra Manulife Mid Cap Fund - Regular Plan - Growth" },
    '0P0001CEW2': { code: '142110', name: "Mahindra Manulife Mid Cap Fund - Direct Plan - Growth" },
    '0P0001D6PT': { code: '143269', name: "Parag Parikh Liquid Fund - Direct Plan - Growth" },
    '0P0001DJAV': { code: '143787', name: "Navi Flexi Cap Fund - Regular Plan - Growth" },
    '0P0001DJAW': { code: '143793', name: "Navi Flexi Cap Fund - Direct Plan - Growth" },
    '0P0001E1W2': { code: '152018', name: "LIC MF Value Fund - Direct Plan - Growth" },
    '0P0001ECG8': { code: '144546', name: "Tata Flexi Cap Fund - Direct Plan - Growth Option" },
    '0P0001ECGC': { code: '144548', name: "Tata Flexi Cap Fund - Regular Plan - Growth Option" },
    '0P0001EP9T': { code: '145110', name: "Axis Large & Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0001EQU4': { code: '145137', name: "Invesco India Small Cap Fund - Direct Plan - Growth" },
    '0P0001EQU7': { code: '145139', name: "Invesco India Small Cap Fund - Regular Plan - Growth" },
    '0P0001EUWW': { code: '145356', name: "Mahindra Manulife Consumption Fund - Direct Plan - Growth" },
    '0P0001FF4D': { code: '146010', name: "Tata Balanced Advantage Fund - Direct Plan - Growth Option" },
    '0P0001FI59': { code: '146196', name: "Edelweiss Small Cap Fund - Direct Plan - Growth" },
    '0P0001FI5D': { code: '146193', name: "Edelweiss Small Cap Fund - Regular Plan - Growth" },
    '0P0001FKEE': { code: '146130', name: "Canara Robeco Small Cap Fund - Direct Plan - GROWTH OPTION" },
    '0P0001FKEH': { code: '146127', name: "Canara Robeco Small Cap Fund - Regular Plan - GROWTH OPTION" },
    '0P0001FTFG': { code: '146376', name: "DSP Nifty 50 Index Fund - Direct Plan - Growth" },
    '0P0001H273': { code: '146772', name: "HSBC Large & Mid Cap Fund - Direct Plan - Growth" },
    '0P0001HBUT': { code: '147206', name: "Mirae Asset Focused Fund - Direct Plan - Growth" },
    '0P0001HI71': { code: '147306', name: "DSP Quant Fund - Direct Plan - Growth" },
    '0P0001HI74': { code: '147303', name: "DSP Quant Fund - Regular Plan - Growth" },
    '0P0001HVXC': { code: '147473', name: "Kotak Focused Fund - Direct Plan - Growth option" },
    '0P0001HYZ5': { code: '147492', name: "Union Focused Fund - Direct Plan - Growth Option" },
    '0P0001HZ17': { code: '147481', name: "Parag Parikh ELSS Tax Saver Fund - Direct Plan - Growth" },
    '0P0001IQ8I': { code: '147757', name: "Tata Focused Fund - Direct Plan - Growth Option" },
    '0P0001IUFU': { code: '147794', name: "Motilal Oswal Nifty 50 Index Fund - Direct Plan - Growth" },
    '0P0001J6FU': { code: '147946', name: "BANDHAN Small Cap Fund - Direct Plan - Growth" },
    '0P0001J6FX': { code: '147944', name: "BANDHAN Small Cap Fund - Regular Plan - Growth" },
    '0P0001JIS1': { code: '151157', name: "HSBC NIFTY 50 Index Fund - Direct Plan - Growth" },
    '0P0001K5KE': { code: '148411', name: "HSBC Focused Fund - Direct Plan - Growth" },
    '0P0001KMZ7': { code: '148481', name: "Invesco India Focused Fund - Direct Plan - Growth" },
    '0P0001KN71': { code: '148507', name: "Sundaram Large Cap Fund ( Formerly Know as Sundaram Blue Chip Fund) - Direct Plan - GROWTH" },
    '0P0001KZ3L': { code: '148567', name: "Mahindra Manulife Focused Fund - Direct Plan - Growth" },
    '0P0001L56I': { code: '148595', name: "DSP Value Fund - Direct Plan - Growth" },
    '0P0001L64O': { code: '148600', name: "ICICI Prudential QUANT FUND - Direct Plan - Growth" },
    '0P0001L64P': { code: '148601', name: "ICICI Prudential QUANT FUND - Direct Plan - IDCW" },
    '0P0001L64R': { code: '148598', name: "ICICI Prudential QUANT FUND - Regular Plan - Growth" },
    '0P0001L76R': { code: '148618', name: "UTI Small Cap Fund - Direct Plan - Growth" },
    '0P0001L76U': { code: '148617', name: "UTI Small Cap Fund - Regular Plan - Growth" },
    '0P0001LHSM': { code: '148658', name: "PGIM India Balanced Advantage Fund - Direct Plan - Direct Growth" },
    '0P0001M2IW': { code: '148883', name: "Canara Robeco Focused Fund - Direct Plan - Growth Option" },
    '0P0001M4P4': { code: '148925', name: "quant Quantamental Fund - Direct Plan - Growth Option" },
    '0P0001M4P5': { code: '148924', name: "quant Quantamental Fund - Direct Plan - IDCW Option" },
    '0P0001M4P7': { code: '148923', name: "quant Quantamental Fund - Regular Plan - Growth Option" },
    '0P0001MK47': { code: '148978', name: "Kotak Nifty 50 Index Fund - Direct Plan - Growth" },
    '0P0001MN6Y': { code: '148993', name: "Axis Quant Fund - Direct Plan - Growth Option" },
    '0P0001MN6Z': { code: '148994', name: "Axis Quant Fund - Direct Plan - IDCW Option" },
    '0P0001MN71': { code: '148992', name: "Axis Quant Fund - Regular Plan - Growth Option" },
    '0P0001MSAF': { code: '149019', name: "PGIM India Small Cap Fund - Direct Plan - Direct Growth" },
    '0P0001MSAI': { code: '149020', name: "PGIM India Small Cap Fund - Regular Plan - Regular Growth" },
    '0P0001MSVD': { code: '149039', name: "Navi Nifty 50 Index Fund - Direct Plan - Growth" },
    '0P0001MZ24': { code: '149085', name: "Canara Robeco Value Fund - Direct Plan - Growth Option" },
    '0P0001MZPF': { code: '149094', name: "Nippon India Flexi Cap Fund - Direct Plan - Growth Option" },
    '0P0001MZPI': { code: '149089', name: "Nippon India Flexi Cap Fund - Regular Plan - Growth Option" },
    '0P0001MZPM': { code: '149104', name: "Mahindra Manulife Flexi Cap Fund - Direct Plan - Growth" },
    '0P0001MZPP': { code: '149101', name: "Mahindra Manulife Flexi Cap Fund - Regular Plan - Growth" },
    '0P0001MZZ5': { code: '149091', name: "UTI Focused Fund (30 stocks) - Direct Plan - Growth" },
    '0P0001N2RC': { code: '149134', name: "SBI Balanced Advantage Fund - Direct Plan - Growth" },
    '0P0001N6Z1': { code: '149166', name: "Axis Value Fund - Direct Plan - Growth Option" },
    '0P0001N9FB': { code: '149185', name: "Kotak Multi Cap Fund - Direct Plan - Growth" },
    '0P0001NI51': { code: '149250', name: "Edelweiss Nifty 50 Index Fund - Direct Plan - Growth" },
    '0P0001NLL3': { code: '149261', name: "LIC MF Balanced Advantage Fund - Direct Plan - Growth" },
    '0P0001NMX8': { code: '149303', name: "BANDHAN MULTI CAP FUND - Direct Plan - Growth" },
    '0P0001NP7E': { code: '149319', name: "360 ONE QUANT FUND - Direct Plan - IDCW Option" },
    '0P0001NP7G': { code: '149317', name: "360 ONE QUANT FUND - Regular Plan - GROWTH Option" },
    '0P0001NQHW': { code: '149335', name: "Quant Value Fund - Direct Plan - Growth Option" },
    '0P0001NS9G': { code: '149373', name: "Axis Nifty 50 Index Fund - Direct Plan - Growth Option" },
    '0P0001NSWS': { code: '149368', name: "HDFC Multi Cap Fund - Direct Plan - Growth Option" },
    '0P0001OAAV': { code: '149763', name: "Invesco India Flexi Cap Fund - Direct Plan - Growth" },
    '0P0001OAAY': { code: '149766', name: "Invesco India Flexi Cap Fund - Regular Plan - Growth" },
    '0P0001PDOI': { code: '150376', name: "Edelweiss Focused Fund - Direct Plan - Growth" },
    '0P0001PEU6': { code: '150440', name: "quant Large Cap Fund - Direct Plan - Growth Option" },
    '0P0001PF4D': { code: '150404', name: "BANDHAN MID CAP FUND - Direct Plan - Growth" },
    '0P0001PF4H': { code: '150402', name: "BANDHAN MID CAP FUND - Regular Plan - Growth" },
    '0P0001PUPL': { code: '150659', name: "LIC MF Multi Cap Fund - Direct Plan - Growth" },
    '0P0001PXW9': { code: '150815', name: "JM Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0001PXWC': { code: '102479', name: "JM Mid Cap Fund-Growth" },
    '0P0001PZQI': { code: '150817', name: "Canara Robeco Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0001PZQL': { code: '150816', name: "Canara Robeco Mid Cap Fund - Regular Plan - Growth Option" },
    '0P0001Q32R': { code: '150915', name: "Mahindra Manulife Small Cap Fund - Direct Plan - Growth" },
    '0P0001Q32U': { code: '150912', name: "Mahindra Manulife Small Cap Fund - Regular Plan - Growth" },
    '0P0001QBAT': { code: '151290', name: "HSBC Multi Cap Fund - Direct Plan - Growth" },
    '0P0001QFHZ': { code: '151412', name: "Mirae Asset Flexi Cap Fund - Direct Plan - Growth" },
    '0P0001QFI2': { code: '151414', name: "Mirae Asset Flexi Cap Fund - Regular Plan - Growth" },
    '0P0001QYWR': { code: '151750', name: "HDFC Defence Fund - Direct Plan - Growth Option" },
    '0P0001R76D': { code: '151804', name: "HDFC Consumption Fund - Direct Plan - Growth Option" },
    '0P0001R7JW': { code: '151824', name: "Canara Robeco Multi Cap Fund - Direct Plan - Growth Option" },
    '0P0001RARX': { code: '151881', name: "Kotak Quant Fund - Direct Plan - Growth" },
    '0P0001RAS0': { code: '151878', name: "Kotak Quant Fund - Regular Plan - Growth" },
    '0P0001RCLE': { code: '151885', name: "UTI Balanced Advantage Fund - Direct Plan - Growth" },
    '0P0001RGIR': { code: '152032', name: "HSBC Consumption Fund - Direct Plan - Growth" },
    '0P0001RINJ': { code: '152059', name: "HDFC Technology Fund - Direct Plan - Growth Option" },
    '0P0001RNZG': { code: '152094', name: "Edelweiss Multi Cap Fund - Direct Plan - Growth" },
    '0P0001RQ6R': { code: '152107', name: "QUANTUM SMALL CAP FUND - Direct Plan - Growth Option" },
    '0P0001RQ6S': { code: '152108', name: "QUANTUM SMALL CAP FUND - Regular Plan - Growth Option" },
    '0P0001RRWM': { code: '152169', name: "Kotak Consumption Fund - Direct Plan - Growth Option" },
    '0P0001RZX9': { code: '152237', name: "Motilal Oswal Small Cap Fund - Direct Plan - Growth" },
    '0P0001RZXC': { code: '152232', name: "Motilal Oswal Small Cap Fund - Regular Plan - Growth" },
    '0P0001S51M': { code: '152310', name: "DSP Multi Cap Fund - Direct Plan - Growth" },
    '0P0001S5IH': { code: '152336', name: "quant Consumption Fund - Direct Plan - Growth Option" },
    '0P0001STED': { code: '152614', name: "JM Small Cap Fund - Direct Plan - Growth Option" },
    '0P0001STEG': { code: '152612', name: "JM Small Cap Fund - Regular Plan - Growth Option" },
    '0P0001T8VF': { code: '152731', name: "Axis Nifty 500 Index Fund - Direct Plan - Growth Option" },
    '0P0001TACK': { code: '152739', name: "Franklin India Multi Cap Fund - Direct Plan - Growth" },
    '0P0001TGTU': { code: '152805', name: "Axis Consumption Fund - Direct Plan - Growth Option" },
    '0P0001TI37': { code: '152815', name: "PGIM India Multi Cap Fund - Direct Plan - Direct Growth" },
    '0P0001TKOK': { code: '152863', name: "Invesco India Technology Fund - Direct Plan - Growth" },
    '0P0001TPWY': { code: '152908', name: "SBI Nifty 500 Index Fund - Direct Plan - Growth" },
    '0P0001UGJP': { code: '153204', name: "UTI Quant Fund - Direct Plan - Growth" },
    '0P0001UGJQ': { code: '153205', name: "UTI Quant Fund - Regular Plan - Growth" },
    '0P0001UH4K': { code: '153196', name: "Mirae Asset Small Cap Fund - Direct Plan - Growth" },
    '0P0001UH4N': { code: '153198', name: "Mirae Asset Small Cap Fund - Regular Plan - Growth" },
    '0P0001UHHP': { code: '153214', name: "Edelweiss Consumption Fund - Direct Plan - Growth" },
    '0P0001UL29': { code: '153303', name: "Mahindra Manulife Value Fund - Direct Plan - Growth" },
    '0P0001V4BY': { code: '153484', name: "Motilal Oswal Infrastructure Fund - Direct Plan - Growth" },
    '0P0001V4PF': { code: '131164', name: "UTI Multi Cap Fund - Growth Option - Direct" },
    '0P0001VOT5': { code: '153629', name: "JM Large & Mid Cap Fund - Direct Plan - Growth Option" },
    '0P0001XSOU': { code: '153025', name: "Motilal Oswal Nifty MidSmall India Consumption Index Fund - Direct Plan - Growth" },
    '0P0001XTO8': { code: '153900', name: "Invesco India Consumption Fund - Direct Plan - Growth" },
    '0P0001Y2XL': { code: '153948', name: "LIC MF Consumption Fund - Direct Plan - Growth" },
    '0P0001Y7SE': { code: '153983', name: "Mirae Asset Infrastructure Fund - Direct Plan - Growth" },
    '0P0001YEFL': { code: '154020', name: "Union Consumption Fund - Direct Plan - Growth Option" },
    '0P0001YIPE': { code: '154088', name: "DSP Nifty 500 Index Fund - Direct Plan - Growth" },
    '0P0001YO9G': { code: '154155', name: "Parag Parikh Large Cap Fund - Direct Plan - Growth" },
    '0P00020GUD': { code: '154244', name: "LIC MF Technology Fund - Direct Plan - Growth" },
    '0P00063EKI': { code: '154798', name: "Kotak Nifty 500 Index Fund - Direct Plan - Growth" },
    '0P00066XVW': { code: '154814', name: "quant Nifty 50 Index Fund - Direct Plan - Growth Option" }
  };

  function normCode(s) {
    return String(s === undefined || s === null ? '' : s).trim().toUpperCase().replace(/^(NSE|BSE|MF)\s*:\s*/, '').replace(/\s+/g, '').replace(/[.\-](BO|NS|BSE|NSE|MF)$/, '');
  }
  function isMsCode(s) { return MS_RE.test(normCode(s)); }
  function isMfIsin(s) { return MF_ISIN_RE.test(normCode(s)); }
  // first Morningstar code found anywhere in a piece of text ('' when none)
  function findMsCode(text) {
    var m = String(text || '').toUpperCase().match(MS_SCAN);
    return m ? m[1] : '';
  }
  // a mutual fund identifier of any kind in the row: Morningstar code or an INF... MF ISIN
  function mfCodeOf(d) {
    if (!d) return '';
    var vals = [d.msId, d.symbol, d.isin, d.name];
    for (var i = 0; i < vals.length; i++) { var c = normCode(vals[i]); if (MS_RE.test(c)) return c; }
    for (i = 0; i < vals.length; i++) { var f = findMsCode(vals[i]); if (f) return f; }
    return '';
  }

  // Yahoo / Morningstar short names -> words AMFI and mfapi.in use ("HDFC Pharma and Healthcare Dir Gr")
  var ABBR = [
    [/\bdir\b/gi, 'Direct'], [/\breg\b/gi, 'Regular'], [/\bgr\b/gi, 'Growth'], [/\bgth\b/gi, 'Growth'],
    [/\bidcw[\s-]*[pr]\b/gi, 'IDCW'], [/\bdiv\b/gi, 'IDCW'], [/\bpl\b/gi, 'Plan'], [/\bfd\b/gi, 'Fund'], [/\beq\b/gi, 'Equity'],
    [/\bopp\b/gi, 'Opportunities'], [/\bopps\b/gi, 'Opportunities'], [/\bsm\s*cp\b/gi, 'Small Cap'], [/\bmd\s*cp\b/gi, 'Mid Cap'],
    [/\blg\s*cp\b/gi, 'Large Cap'], [/\bcp\b/gi, 'Cap'], [/\bmlt\b/gi, 'Multi'], [/\bidx\b/gi, 'Index'], [/\bbal\b/gi, 'Balanced'],
    [/\badv\b/gi, 'Advantage'], [/\bsvgs\b/gi, 'Savings'], [/\btx\s*svr\b/gi, 'Tax Saver'], [/\bliq\b/gi, 'Liquid'],
    [/\binfra\b/gi, 'Infrastructure'], [/\bst\b/gi, 'Short Term'], [/\bmgd\b/gi, 'Managed'], [/\bhyb\b/gi, 'Hybrid'],
    [/\bpru\b/gi, 'Prudential'], [/\bfof\b/gi, 'FOF'], [/\bmfg\b/gi, 'Manufacturing'], [/\bcons\b/gi, 'Consumption'], [/\btech\b/gi, 'Technology']
  ];
  function expandName(n) {
    var s = String(n || '').replace(/\s+/g, ' ').trim();
    ABBR.forEach(function (a) { s = s.replace(a[0], a[1]); });
    return s.replace(/\s+/g, ' ').trim();
  }
  var PLAN_WORDS = /\b(direct|regular|plan|growth|option|idcw|dividend|payout|reinvestment|reinvest|fund|scheme|the|of|and|&|-)\b/gi;
  // short search text for mfapi.in: the scheme's own words without plan / option words
  function searchQuery(name) {
    var s = expandName(name).replace(/\(.*?\)/g, ' ').replace(PLAN_WORDS, ' ').replace(/[^A-Za-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s.split(' ').slice(0, 5).join(' ');
  }
  // fallback search text: AMC + first category words ("UTI Liquid")
  function simpleQuery(name) { return searchQuery(name).split(' ').slice(0, 3).join(' '); }
  function tokens(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(function (w) { return w && !/^(fund|plan|option|the|of|and|direct|regular|growth|idcw)$/.test(w); }); }
  // choose the scheme from mfapi.in search results [{schemeCode, schemeName}] that matches the name best
  // returns {schemeCode, schemeName, score, sure} or null
  var ODD_RE = /\b(unclaimed|institutional|institution|series|segregated|bonus|retail|super|daily|weekly|fortnightly|monthly|quarterly|half[\s-]*yearly|annual|flexi idcw|interval|closed)\b/i;
  function pickScheme(results, name) {
    if (!results || !results.length) return null;
    var full = expandName(name), direct = /\bdirect\b/i.test(full), regular = /\bregular\b/i.test(full);
    var idcw = /\b(idcw|dividend)\b/i.test(full), growth = /\bgrowth\b/i.test(full) && !idcw, reinv = /\b(idcw|dividend)[\s-]*(r|reinvest\w*)\b/i.test(String(name)) || /reinvest/i.test(full);
    var want = tokens(full), best = null, odd = ODD_RE.test(full);
    results.forEach(function (r) {
      var sn = String(r.schemeName || ''), have = tokens(sn), hit = 0, extra = 0;
      want.forEach(function (w) { if (have.indexOf(w) >= 0) hit++; });
      have.forEach(function (w) { if (want.indexOf(w) < 0 && !/^(payout|reinvestment|reinvest|transfer|option|scheme)$/.test(w)) extra++; });
      var score = want.length ? hit / want.length : 0, ok = true;
      var isDirect = /\bdirect\b/i.test(sn), isIdcw = /\b(idcw|dividend|bonus)\b/i.test(sn), isReinv = /reinvest/i.test(sn);
      if (direct && isDirect) score += 0.3; else if (direct && !isDirect) { score -= 0.4; ok = false; }
      if (regular && !isDirect) score += 0.2; else if (regular && isDirect) { score -= 0.4; ok = false; }
      if (!direct && !regular && isDirect) score += 0.05;
      if (idcw === isIdcw) score += 0.2; else { score -= 0.5; if (idcw || growth) ok = false; }
      if (idcw && isIdcw) { if (reinv === isReinv) score += 0.05; else { score -= 0.1; ok = false; } }
      if (/\bgrowth\b/i.test(sn) && !idcw) score += 0.05;
      if (!odd && ODD_RE.test(sn)) { score -= 0.3; ok = false; }
      score -= Math.min(extra, 4) * 0.03;
      if (!best || score > best.score) best = { schemeCode: String(r.schemeCode), schemeName: sn, score: score, ok: ok };
    });
    if (best) { best.sure = best.ok && best.score >= 0.85; delete best.ok; }
    return best;
  }

  function lookup(code, map) {
    code = /^N:/.test(String(code || '')) ? String(code) : normCode(code);
    return (map && map[code]) || BUNDLED[code] || null;
  }

  // Import rows: a Morningstar code or an MF ISIN in the symbol / ISIN / name column makes the row a mutual fund.
  // The code moves to d.msId; the name, when it is only the code, is cleared (filled from the mapping or lookup).
  function fixDraft(d, map) {
    if (!d) return d;
    var code = mfCodeOf(d);
    if (code) {
      d.type = 'mf'; d.msId = code;
      if (normCode(d.isin) === code) d.isin = '';
      if (normCode(d.symbol) === code || findMsCode(d.symbol) === code) d.symbol = '';
      if (d.name) d.name = String(d.name).replace(new RegExp('\\b' + code + '(\\.(BO|NS))?\\b', 'i'), ' ').replace(/^[\s\-–|:,]+|[\s\-–|:,]+$/g, '').replace(/\s+/g, ' ').trim();
      if (d.name && normCode(d.name) === code) d.name = '';
      var hit = lookup(code, map);
      if (hit) { if (!d.schemeCode) d.schemeCode = hit.code; if (!d.name || d.name.length < 6) d.name = hit.name; }
    } else if (isMfIsin(d.isin) && d.type !== 'mf' && !/\b(etf|bees)\b/i.test(String(d.name || '')) && (!d.symbol || normCode(d.symbol) === normCode(d.isin))) {
      d.type = 'mf';
    }
    return d;
  }
  function fixDrafts(list, map) { (list || []).forEach(function (d) { fixDraft(d, map); }); return list; }

  // A scheme name rather than a share: "... Fund", "Direct Plan", "Dir Gr", "IDCW"... (ETFs / BeES are listed shares)
  function looksLikeFundName(n) {
    n = String(n || '');
    if (!n || /\b(etf|bees|ltd|limited)\b/i.test(n)) return false;
    return /\b(fund|fof|direct plan|regular plan|idcw)\b/i.test(n) || /\b(dir|direct|reg|regular)\s*[-.]?\s*(gr|growth|idcw|div)\b/i.test(n) ||
      (/\bgrowth\b/i.test(n) && /\b(plan|option|direct|regular)\b/i.test(n));
  }
  // A stock holding that is really a mutual fund: Morningstar code (0P..., F0000...) as symbol / ISIN / name, an INF
  // ISIN with no ticker, or a scheme name with no exchange listing. listed(h) (optional) says the symbol has a live
  // NSE / BSE share quote.
  function stockIsMf(h, listed) {
    if (!h || h.type !== 'stock' || h.keepStock) return false;
    if (mfCodeOf(h)) return true;
    // 2.14.1: an ETF / BeES held in demat (INF ISIN, e.g. ICICI Bharat 22 ETF) is an exchange-listed share
    if (/\b(etf|bees)\b/i.test(String(h.name || '')) && !looksLikeFundName(h.name)) return false;
    var sym = normCode(h.symbol), isListed = listed ? !!listed(h) : false;
    var noTicker = !sym || sym === normCode(h.isin) || isMfIsin(sym) || /\s/.test(String(h.symbol).trim()) || !/^[A-Z0-9&\-]{1,20}$/.test(sym) || looksLikeFundName(h.symbol);
    var fundName = looksLikeFundName(h.name) || looksLikeFundName(h.symbol);
    if (isMfIsin(h.isin) && noTicker) return true;
    if (isMfIsin(sym)) return true;
    // scheme name: moves when it has no ticker, or when the price check found no NSE / BSE listing for its symbol
    if (fundName && (noTicker || (listed && !isListed))) return true;
    return false;
  }
  function toMf(h, map) {
    var code = mfCodeOf(h), hit = code ? lookup(code, map) : null, qty = +h.qty || 0;
    var name = String(h.name || '').trim();
    if (!name || normCode(name) === code || normCode(name) === normCode(h.symbol) && !looksLikeFundName(name) || normCode(name) === normCode(h.isin)) name = '';
    if (!name && looksLikeFundName(h.symbol)) name = String(h.symbol).trim();
    var isin = isMfIsin(h.isin) ? normCode(h.isin) : (isMfIsin(h.symbol) ? normCode(h.symbol) : '');
    var out = {
      id: h.id, type: 'mf', memberId: h.memberId,
      schemeCode: hit ? hit.code : '', name: (hit && (!name || name.length < 6)) ? hit.name : name,
      isin: isin, units: qty,
      invested: Math.round(qty * (+h.avgPrice || 0) * 100) / 100,
      buyDate: h.buyDate || '', source: h.source || '', folio: h.folio || '', migratedFrom: 'stock'
    };
    if (code) out.msId = code;
    if (+h.lastPrice > 0) out.lastNav = +h.lastPrice;
    if (h.notes) out.notes = h.notes;
    return out;
  }
  // Moves every stock holding that is really a mutual fund (all folders). Returns the number moved.
  function migrateState(S, map, listed) { return reclassify(S, map, listed).moved.length; }
  // 2.10.1: runs on every app open, Drive load, restore and import (idempotent, no "done" flag).
  // Returns {moved:[original stock holdings], dropped:[ids of moved copies that duplicated an MF already in the folder]}
  function reclassify(S, map, listed) {
    var out = { moved: [], dropped: [] }, hs = S.holdings || [];
    hs.forEach(function (h, i) { if (stockIsMf(h, listed)) { out.moved.push(JSON.parse(JSON.stringify(h))); hs[i] = toMf(h, map); } });
    if (!out.moved.length) return out;
    var movedIds = {}; out.moved.forEach(function (h) { movedIds[h.id] = 1; });
    // a re-import may already have added the same fund as MF in the same folder: keep that one, drop the moved copy
    S.holdings = hs.filter(function (h) {
      if (!movedIds[h.id] || !h.msId && !h.isin) return true;
      var twin = hs.filter(function (x) { return x !== h && x.type === 'mf' && !movedIds[x.id] && x.memberId === h.memberId && (h.msId ? x.msId === h.msId : x.isin === h.isin) && Math.abs((+x.units || 0) - (+h.units || 0)) <= Math.max(0.001, Math.abs(+h.units || 0) * 0.01); })[0];
      if (twin) { out.dropped.push(h.id); return false; }
      return true;
    });
    return out;
  }
  // key used to remember a scheme for funds that came without one (Morningstar code, else MF ISIN, else name)
  function fundKey(h) {
    if (!h) return '';
    if (h.msId) return normCode(h.msId);
    if (isMfIsin(h.isin)) return normCode(h.isin);
    var n = String(h.name || '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    return n ? 'N:' + n : '';
  }
  // Fill scheme code / name on MF holdings that carry a Morningstar code once a mapping is known.
  function applyMap(S, map) {
    var n = 0;
    (S.holdings || []).forEach(function (h) {
      if (h.type !== 'mf' || h.schemeCode) return;
      var k = fundKey(h), hit = k ? lookup(k, map) : null; if (!hit) return;
      h.schemeCode = hit.code; if (!h.name || h.name.length < 6) h.name = hit.name; n++;
    });
    return n;
  }

  var MfCodes = {
    BUNDLED: BUNDLED, normCode: normCode, isMsCode: isMsCode, isMfIsin: isMfIsin, findMsCode: findMsCode, mfCodeOf: mfCodeOf,
    expandName: expandName, searchQuery: searchQuery, pickScheme: pickScheme, lookup: lookup,
    fixDraft: fixDraft, fixDrafts: fixDrafts, stockIsMf: stockIsMf, looksLikeFundName: looksLikeFundName, reclassify: reclassify, fundKey: fundKey, toMf: toMf, migrateState: migrateState, applyMap: applyMap, simpleQuery: simpleQuery
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = MfCodes;
  else root.MfCodes = MfCodes;
})(typeof window !== 'undefined' ? window : this);
